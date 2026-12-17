import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProductPageDto, RunDto, RunPageDto } from '@listinglift/shared';
import { AppError } from '../../src/lib/errors';
import { createTestApp, sampleListing, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const createRun = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  t.app.inject({ method: 'POST', url: '/v1/runs', payload: body, headers });
const getRun = async (id: string) => (await t.app.inject({ method: 'GET', url: `/v1/runs/${id}` })).json<RunDto>();

describe('system', () => {
  it('reports health, readiness and meta', async () => {
    expect((await t.app.inject('/health')).json()).toEqual({ status: 'ok' });
    expect((await t.app.inject('/ready')).json()).toEqual({ status: 'ready' });
    const meta = (await t.app.inject('/v1/meta')).json();
    expect(meta.llm).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5', promptVersion: 'optimize-v1' });
    expect(meta.marketplaces.length).toBeGreaterThan(3);
  });

  it('returns the error envelope for unknown routes and bad input', async () => {
    const notFound = await t.app.inject('/nope');
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json().error.code).toBe('NOT_FOUND');

    const invalid = await createRun({ input: 'not-an-asin' });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error).toMatchObject({ code: 'INVALID_ASIN', requestId: expect.any(String) });

    const missing = await createRun({});
    expect(missing.json().error.code).toBe('VALIDATION_ERROR');

    const badId = await t.app.inject('/v1/runs/123');
    expect(badId.statusCode).toBe(400);
  });
});

describe('run lifecycle', () => {
  it('creates, executes and stores a completed run with costs', async () => {
    const res = await createRun({ input: 'https://www.amazon.in/dp/b08n5wrwnw?ref=x' });
    expect(res.statusCode).toBe(202);
    const created = res.json<RunDto>();
    expect(created).toMatchObject({ status: 'queued', product: { asin: 'B08N5WRWNW', marketplace: 'IN' }, llmModel: 'claude-opus-5-5' });

    await t.runAll();
    const run = await getRun(created.id);
    expect(run.status).toBe('completed');
    expect(run.snapshot).toMatchObject({ title: sampleListing.title, bullets: sampleListing.bullets });
    expect(run.result!.bullets).toHaveLength(5);
    expect(run.result!.optimizedScore).toBeGreaterThan(run.result!.originalScore);
    expect(run.result!.scoreBreakdown!.version).toBe(1);
    expect(run.providerCalls!.map((c) => c.operation)).toEqual(['fetch_listing', 'generate']);
    // fetch $0.001 + LLM (1000 in × $4 + 1000 out × $20) / 1M = $0.025
    expect(run.totalCostUsd).toBeCloseTo(0.025, 6);
    expect(run.startedAt).not.toBeNull();
    expect(run.finishedAt).not.toBeNull();
  });

  it('reuses a fresh snapshot instead of fetching again, unless forced', async () => {
    const a = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.runAll();
    const b = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.runAll();
    expect(t.source.calls).toBe(1);
    expect((await getRun(b.id)).snapshot!.id).toBe((await getRun(a.id)).snapshot!.id);

    await createRun({ input: 'B08N5WRWNW', forceRefresh: true });
    await t.runAll();
    expect(t.source.calls).toBe(2);
  });

  it('is idempotent on Idempotency-Key', async () => {
    const headers = { 'idempotency-key': 'key-1234567890' };
    const first = await createRun({ input: 'B08N5WRWNW' }, headers);
    const second = await createRun({ input: 'B08N5WRWNW' }, headers);
    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(200);
    expect(second.json<RunDto>().id).toBe(first.json<RunDto>().id);
    expect(t.dispatcher.ids).toHaveLength(1);
  });

  it('executes each run at most once', async () => {
    const run = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await Promise.all([t.container.runService.execute(run.id), t.container.runService.execute(run.id)]);
    expect(t.llm.calls).toBe(1);
  });

  it('stores failures with their error code and allows retry', async () => {
    t.source.behaviour = new AppError('FETCH_BLOCKED', 'Amazon returned a robot check (CAPTCHA)');
    const run = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.runAll();
    const failed = await getRun(run.id);
    expect(failed).toMatchObject({ status: 'failed', error: { code: 'FETCH_BLOCKED' }, snapshot: null, result: null });
    expect(failed.providerCalls![0]).toMatchObject({ status: 'failed', errorCode: 'FETCH_BLOCKED' });

    t.source.behaviour = sampleListing;
    const retry = await t.app.inject({ method: 'POST', url: `/v1/runs/${run.id}/retry` });
    expect(retry.statusCode).toBe(202);
    await t.runAll();
    expect((await getRun(retry.json<RunDto>().id)).status).toBe('completed');
  });

  it('fails with LLM_OUTPUT_INVALID when the model output is unusable', async () => {
    t.llm.output = { nope: true };
    const run = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.runAll();
    expect((await getRun(run.id)).error?.code).toBe('LLM_OUTPUT_INVALID');
    expect(t.llm.calls).toBe(2); // generate + repair
  });

  it('reaps stale runs', async () => {
    const run = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.container.dbHandle.sql`UPDATE runs SET updated_at = now() - interval '1 hour' WHERE id = ${run.id}`;
    expect(await t.container.reaper.sweep()).toEqual([run.id]);
    expect((await getRun(run.id)).error?.code).toBe('RUN_TIMEOUT');
    await t.container.runService.execute(run.id); // late worker does nothing
    expect(t.llm.calls).toBe(0);
  });
});

describe('history', () => {
  it('lists products with latest run, searches and paginates', async () => {
    for (const asin of ['B000000001', 'B000000002', 'B000000003']) await createRun({ input: asin });
    await t.runAll();
    await createRun({ input: 'B000000001' }); // bump B…1 to most recent
    await t.runAll();

    const page1 = (await t.app.inject('/v1/products?limit=2')).json<ProductPageDto>();
    expect(page1.items.map((p) => p.asin)).toEqual(['B000000001', 'B000000003']);
    expect(page1.items[0]).toMatchObject({ runCount: 2, title: sampleListing.title, latestRun: { status: 'completed' } });
    expect(page1.nextCursor).toBeTruthy();

    const page2 = (await t.app.inject(`/v1/products?limit=2&cursor=${page1.nextCursor}`)).json<ProductPageDto>();
    expect(page2.items.map((p) => p.asin)).toEqual(['B000000002']);
    expect(page2.nextCursor).toBeNull();

    const search = (await t.app.inject('/v1/products?query=000002')).json<ProductPageDto>();
    expect(search.items.map((p) => p.asin)).toEqual(['B000000002']);
    const byTitle = (await t.app.inject('/v1/products?query=wireless%20earbuds')).json<ProductPageDto>();
    expect(byTitle.items).toHaveLength(3);
  });

  it('shows a product timeline and flags listing changes', async () => {
    const first = (await createRun({ input: 'B08N5WRWNW' })).json<RunDto>();
    await t.runAll();
    t.source.behaviour = { ...sampleListing, title: `${sampleListing.title} New` };
    await createRun({ input: 'B08N5WRWNW', forceRefresh: true });
    await t.runAll();

    const detail = (await t.app.inject(`/v1/products/${first.product.id}`)).json();
    expect(detail.latestSnapshot.title).toBe(`${sampleListing.title} New`);
    expect(detail.title).toBe(`${sampleListing.title} New`);

    const timeline = (await t.app.inject(`/v1/products/${first.product.id}/runs`)).json<RunPageDto>();
    expect(timeline.items).toHaveLength(2);
    expect(timeline.items.map((r) => r.listingChanged)).toEqual([true, false]);
  });
});
