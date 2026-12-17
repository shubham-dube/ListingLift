import { MARKETPLACES } from '@listinglift/shared';
import { emptyUsage } from '../../lib/call-recorder';
import { AppError, toAppError } from '../../lib/errors';
import { withRetry } from '../../lib/retry';
import type { Clock } from '../../lib/runtime';
import { classifyPage, extractListing } from './parser/extract';
import type { HtmlFetcher, ListingRequest, ListingResult, ListingSource, ParsedListing } from './types';

export const productUrl = (asin: string, domain: string): string => `https://${domain}/dp/${asin}`;

/** Turns a fetched page into a listing or a typed error. Pure apart from the parser. */
export function interpretPage(html: string, httpStatus: number, asin: string): ParsedListing {
  const kind = classifyPage(html, httpStatus);
  if (kind === 'captcha') throw new AppError('FETCH_BLOCKED', 'Amazon returned a robot check (CAPTCHA)');
  if (kind === 'not_found') throw new AppError('PRODUCT_NOT_FOUND', 'No product page exists for this ASIN');
  if (kind === 'error_page' || httpStatus === 429 || httpStatus >= 500) {
    throw new AppError('FETCH_FAILED', `Amazon returned HTTP ${httpStatus}`, { details: { httpStatus } });
  }
  if (httpStatus >= 400) {
    throw new AppError('FETCH_FAILED', `Unexpected HTTP ${httpStatus}`, { retryable: false, details: { httpStatus } });
  }
  const listing = extractListing(html, asin);
  if (!listing.title) throw new AppError('PARSE_FAILED', 'The product page did not contain a title');
  return listing;
}

/**
 * Fetches a product page via an HtmlFetcher (direct or vendor), retries
 * transient failures, records every attempt, and parses with our parser.
 */
export class HtmlListingSource implements ListingSource {
  readonly id: string;

  constructor(
    private readonly fetcher: HtmlFetcher,
    private readonly clock: Clock,
    private readonly attempts = 2,
  ) {
    this.id = fetcher.id;
  }

  async fetch(req: ListingRequest): Promise<ListingResult> {
    const url = productUrl(req.asin, MARKETPLACES[req.marketplace].domain);
    const listing = await withRetry(
      async (attempt) => {
        const startedAt = this.clock.now();
        let httpStatus: number | null = null;
        try {
          const page = await this.fetcher.fetchHtml(url, { marketplace: req.marketplace, signal: req.signal });
          httpStatus = page.status;
          const parsed = interpretPage(page.html, page.status, req.asin);
          this.record(req, attempt, startedAt, httpStatus, null);
          return parsed;
        } catch (error) {
          const appError = toAppError(error, 'FETCH_FAILED');
          this.record(req, attempt, startedAt, httpStatus, appError.code);
          throw appError;
        }
      },
      { attempts: this.attempts, baseDelayMs: 400, maxDelayMs: 2000, signal: req.signal },
    );
    return { listing, source: this.id };
  }

  private record(req: ListingRequest, attempt: number, startedAt: Date, httpStatus: number | null, errorCode: string | null) {
    req.record?.({
      operation: 'fetch_listing',
      provider: this.id,
      model: null,
      attempt,
      status: errorCode ? 'failed' : 'succeeded',
      errorCode,
      httpStatus,
      ...emptyUsage,
      costUsd: this.fetcher.costPerRequestUsd,
      startedAt,
      durationMs: Math.max(0, this.clock.now().getTime() - startedAt.getTime()),
    });
  }
}
