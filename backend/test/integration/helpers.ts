import type { FastifyInstance } from 'fastify';
import Fastify from 'fastify';
import { buildApp } from '../../src/app';
import { loadConfig } from '../../src/config/env';
import { buildContainer, type Container } from '../../src/container';
import { createDb, type DbHandle } from '../../src/db/client';
import { runMigrations } from '../../src/db/migrate';
import type { ListingRequest, ListingResult, ListingSource, ParsedListing } from '../../src/modules/listing-source';
import type { LlmProvider, LlmRequest, LlmResponse } from '../../src/modules/optimizer';
import type { RunDispatcher } from '../../src/modules/runs/dispatcher';
import { AppError } from '../../src/lib/errors';

export const TEST_DB_URL = process.env.DATABASE_URL_TEST ?? 'postgres://postgres@localhost:5432/listinglift_test';

let migrated = false;
export async function freshDb(): Promise<DbHandle> {
  if (!migrated) {
    await runMigrations(TEST_DB_URL);
    migrated = true;
  }
  const handle = createDb({ url: TEST_DB_URL, poolMax: 5 });
  await handle.sql`TRUNCATE provider_calls, runs, listing_snapshots, products CASCADE`;
  return handle;
}

export const sampleListing: ParsedListing = {
  title: 'Acme Wireless Earbuds Bluetooth 5.3 40H Playtime',
  bullets: ['40-HOUR PLAYTIME: Up to 8 hours per charge.', 'IPX7 WATERPROOF: Sweat resistant.'],
  description: 'Acme earbuds with 10 mm drivers.',
  brand: 'Acme',
  categoryPath: ['Electronics'],
  imageUrl: null,
  resolvedAsin: 'B08N5WRWNW',
  warnings: [],
};

export const sampleOutput = {
  title: 'Acme Wireless Earbuds, Bluetooth 5.3 In-Ear Headphones with 40H Playtime and IPX7 Waterproof Rating for Running',
  bullets: [
    'ALL-DAY LISTENING: Up to 8 hours per charge and 40 hours in total with the compact charging case.',
    'STABLE BLUETOOTH 5.3: Fast pairing and a steady connection for music, calls and video on the go.',
    'IPX7 WATERPROOF: Sweat and rain resistant design that keeps up with workouts and wet commutes.',
    'RICH BALANCED SOUND: 10 mm drivers deliver clear vocals and deep bass at every volume level.',
    'SECURE COMFORTABLE FIT: Lightweight in-ear design stays in place during runs and long calls.',
  ],
  description:
    'Acme Wireless Earbuds are built for people who move. Bluetooth 5.3 pairs quickly and keeps a steady connection.\n\nWith 8 hours per charge and 40 hours in total, they last through workouts and commutes. The IPX7 rating means sweat and rain are not a problem.',
  keywords: [
    { term: 'running earbuds', rationale: 'Sport use case.' },
    { term: 'gym headphones', rationale: 'Gym intent.' },
    { term: 'sweatproof earphones', rationale: 'Synonym.' },
  ],
  rationale: { title: 'Front-loaded.', bullets: 'Benefit-first.', description: 'Narrative.' },
  changeSummary: 'Clearer copy.',
};

export class FakeSource implements ListingSource {
  readonly id = 'fake';
  calls = 0;
  constructor(public behaviour: ParsedListing | AppError = sampleListing) {}
  async fetch(req: ListingRequest): Promise<ListingResult> {
    this.calls++;
    const startedAt = new Date();
    const failed = this.behaviour instanceof AppError;
    req.record?.({
      operation: 'fetch_listing', provider: 'direct_html', model: null, attempt: 1, status: failed ? 'failed' : 'succeeded',
      errorCode: failed ? (this.behaviour as AppError).code : null, httpStatus: 200, inputTokens: null, outputTokens: null,
      cacheReadTokens: null, cacheWriteTokens: null, costUsd: 0.001, startedAt, durationMs: 5,
    });
    if (this.behaviour instanceof AppError) throw this.behaviour;
    return { listing: this.behaviour, source: 'direct_html' };
  }
}

export class FakeLlm implements LlmProvider {
  readonly id = 'anthropic';
  readonly model = 'claude-opus-5-5';
  calls = 0;
  constructor(public output: unknown = sampleOutput) {}
  async generateJson<T>(_req: LlmRequest<T>): Promise<LlmResponse> {
    this.calls++;
    return { data: this.output, model: this.model, stopReason: 'end_turn', usage: { inputTokens: 1000, outputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }
}

/** Collects dispatched run ids so tests can execute them deterministically. */
export class ManualDispatcher implements RunDispatcher {
  ids: string[] = [];
  dispatch(runId: string): void {
    this.ids.push(runId);
  }
  async drain(): Promise<void> {}
}

export interface TestApp {
  app: FastifyInstance;
  container: Container;
  source: FakeSource;
  llm: FakeLlm;
  dispatcher: ManualDispatcher;
  runAll(): Promise<void>;
  close(): Promise<void>;
}

export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const dbHandle = await freshDb();
  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DB_URL, RATE_LIMIT_RUNS_PER_MINUTE: '1000', ...env });
  const source = new FakeSource();
  const llm = new FakeLlm();
  const dispatcher = new ManualDispatcher();
  const logger = Fastify({ logger: false }).log;
  const container = buildContainer(config, logger, { dbHandle, listingSource: source, llm, dispatcher });
  const app = await buildApp(container, logger);
  return {
    app,
    container,
    source,
    llm,
    dispatcher,
    async runAll() {
      for (const id of dispatcher.ids.splice(0)) await container.runService.execute(id);
    },
    async close() {
      await app.close();
      await dbHandle.close();
    },
  };
}
