import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HtmlListingSource, SourceChain, type FetchedPage, type HtmlFetcher } from '../../src/modules/listing-source';
import type { ProviderCallRecord } from '../../src/lib/call-recorder';
import { systemClock } from '../../src/lib/runtime';

const fixture = (name: string) => readFileSync(path.join(__dirname, '../fixtures/amazon', name), 'utf8');

class FakeFetcher implements HtmlFetcher {
  calls = 0;
  constructor(
    readonly id: string,
    private readonly pages: FetchedPage[],
    readonly costPerRequestUsd = 0,
  ) {}
  async fetchHtml(): Promise<FetchedPage> {
    const page = this.pages[Math.min(this.calls, this.pages.length - 1)]!;
    this.calls++;
    return page;
  }
}

const page = (name: string, status = 200): FetchedPage => ({ html: fixture(name), status, finalUrl: 'x' });

describe('SourceChain', () => {
  it('falls through from a blocked direct fetch to the scraper and records every attempt', async () => {
    const direct = new FakeFetcher('direct_html', [page('captcha.html')]);
    const scraper = new FakeFetcher('scraper_html', [page('product-standard.html')], 0.00049);
    const chain = new SourceChain([new HtmlListingSource(direct, systemClock, 2), new HtmlListingSource(scraper, systemClock)]);
    const calls: ProviderCallRecord[] = [];

    const result = await chain.fetch({ asin: 'B0TESTSTD1', marketplace: 'US', record: (c) => calls.push(c) });

    expect(result.source).toBe('scraper_html');
    expect(result.listing.bullets).toHaveLength(5);
    expect(direct.calls).toBe(2); // blocked is retryable → retried once
    expect(calls.map((c) => [c.provider, c.attempt, c.status, c.errorCode])).toEqual([
      ['direct_html', 1, 'failed', 'FETCH_BLOCKED'],
      ['direct_html', 2, 'failed', 'FETCH_BLOCKED'],
      ['scraper_html', 1, 'succeeded', null],
    ]);
    expect(calls[2]!.costUsd).toBe(0.00049);
  });

  it('stops immediately on PRODUCT_NOT_FOUND', async () => {
    const direct = new FakeFetcher('direct_html', [page('not-found.html', 404)]);
    const scraper = new FakeFetcher('scraper_html', [page('product-standard.html')]);
    const chain = new SourceChain([new HtmlListingSource(direct, systemClock), new HtmlListingSource(scraper, systemClock)]);

    await expect(chain.fetch({ asin: 'B000000000', marketplace: 'US' })).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' });
    expect(direct.calls).toBe(1);
    expect(scraper.calls).toBe(0);
  });

  it('reports the last error when every source is blocked', async () => {
    const chain = new SourceChain([
      new HtmlListingSource(new FakeFetcher('direct_html', [page('captcha.html')]), systemClock, 1),
    ]);
    await expect(chain.fetch({ asin: 'B08N5WRWNW', marketplace: 'US' })).rejects.toMatchObject({ code: 'FETCH_BLOCKED' });
  });
});
