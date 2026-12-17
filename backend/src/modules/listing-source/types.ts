import type { MarketplaceCode } from '@listinglift/shared';
import type { ProviderCallRecord } from '../../lib/call-recorder';

/** Normalized listing extracted from a product page, whatever the transport. */
export interface ParsedListing {
  title: string;
  bullets: string[];
  description: string | null;
  brand: string | null;
  categoryPath: string[];
  imageUrl: string | null;
  /** ASIN the page actually shows (variation redirects), when detectable. */
  resolvedAsin: string | null;
  /** Codes such as BULLETS_MISSING, DESCRIPTION_FROM_APLUS, ASIN_REDIRECTED. */
  warnings: string[];
}

export interface ListingRequest {
  asin: string;
  marketplace: MarketplaceCode;
  signal?: AbortSignal;
  /** Receives one record per external call (success or failure). */
  record?: (call: ProviderCallRecord) => void;
}

export interface ListingResult {
  listing: ParsedListing;
  source: string;
}

/** Port: anything that can produce a ParsedListing for an ASIN. */
export interface ListingSource {
  readonly id: string;
  fetch(req: ListingRequest): Promise<ListingResult>;
}

export interface FetchedPage {
  status: number;
  html: string;
  finalUrl: string;
}

/** Transport: how HTML is obtained (direct, via a scraping vendor, …). */
export interface HtmlFetcher {
  readonly id: string;
  /** Cost of one request in USD, for cost tracking (0 for direct). */
  readonly costPerRequestUsd: number;
  fetchHtml(url: string, opts: { marketplace: MarketplaceCode; signal?: AbortSignal }): Promise<FetchedPage>;
}
