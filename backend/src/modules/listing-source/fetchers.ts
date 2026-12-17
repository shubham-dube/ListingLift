import { MARKETPLACES, type MarketplaceCode } from '@listinglift/shared';
import { AppError } from '../../lib/errors';
import type { FetchedPage, HtmlFetcher } from './types';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function timeoutSignal(timeoutMs: number, parent?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return parent ? AbortSignal.any([parent, timeout]) : timeout;
}

async function readPage(response: Response): Promise<FetchedPage> {
  return { status: response.status, html: await response.text(), finalUrl: response.url };
}

function networkError(error: unknown, provider: string): AppError {
  const timedOut = error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError');
  return new AppError('FETCH_FAILED', timedOut ? `${provider} request timed out` : `${provider} request failed`, {
    cause: error,
  });
}

/** Direct request to Amazon with browser-like headers. Works from residential IPs; datacenter IPs usually get CAPTCHA. */
export class DirectHtmlFetcher implements HtmlFetcher {
  readonly id = 'direct_html';
  readonly costPerRequestUsd = 0;
  constructor(private readonly timeoutMs: number) {}

  async fetchHtml(url: string, opts: { marketplace: MarketplaceCode; signal?: AbortSignal }): Promise<FetchedPage> {
    const locale = MARKETPLACES[opts.marketplace].locale;
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: timeoutSignal(this.timeoutMs, opts.signal),
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': `${locale},${locale.split('-')[0]};q=0.9`,
          'Cache-Control': 'no-cache',
          'Upgrade-Insecure-Requests': '1',
        },
      });
      return await readPage(response);
    } catch (error) {
      throw networkError(error, 'Amazon');
    }
  }
}

const SCRAPER_COUNTRY: Record<MarketplaceCode, string> = { US: 'us', IN: 'in', UK: 'uk', DE: 'de', CA: 'ca', AE: 'ae' };

/**
 * ScraperAPI (https://www.scraperapi.com) — fetches the page through its proxy
 * pool with CAPTCHA handling and returns the raw HTML, which our parser reads.
 * Other vendors (ScrapingBee, Zyte, Oxylabs, Bright Data) are drop-in alternatives.
 */
export class ScraperApiFetcher implements HtmlFetcher {
  readonly id = 'scraper_html';
  constructor(
    private readonly opts: { apiKey: string; baseUrl: string; timeoutMs: number; renderJs: boolean; costPerRequestUsd: number },
  ) {}

  get costPerRequestUsd(): number {
    return this.opts.costPerRequestUsd;
  }

  async fetchHtml(url: string, opts: { marketplace: MarketplaceCode; signal?: AbortSignal }): Promise<FetchedPage> {
    const endpoint = new URL(this.opts.baseUrl);
    endpoint.searchParams.set('api_key', this.opts.apiKey);
    endpoint.searchParams.set('url', url);
    endpoint.searchParams.set('country_code', SCRAPER_COUNTRY[opts.marketplace]);
    if (this.opts.renderJs) endpoint.searchParams.set('render', 'true');
    try {
      const response = await fetch(endpoint, { signal: timeoutSignal(this.opts.timeoutMs, opts.signal) });
      // Vendor-level failures (auth, quota) are not Amazon's answer.
      if (response.status === 401 || response.status === 403) {
        throw new AppError('FETCH_FAILED', 'Scraping provider rejected the API key', { retryable: false });
      }
      return { ...(await readPage(response)), finalUrl: url };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw networkError(error, 'Scraping provider');
    }
  }
}
