import { AppError, toAppError } from '../../lib/errors';
import type { ListingRequest, ListingResult, ListingSource } from './types';

/** Errors that mean "this transport could not get through" — worth trying the next source. */
const FALL_THROUGH = new Set(['FETCH_BLOCKED', 'FETCH_FAILED']);

/**
 * Tries sources in configured order (ADR-0004). Stops at the first success or
 * at a definitive answer (e.g. PRODUCT_NOT_FOUND, PARSE_FAILED).
 */
export class SourceChain implements ListingSource {
  readonly id = 'chain';

  constructor(private readonly sources: readonly ListingSource[]) {
    if (!sources.length) throw new Error('SourceChain needs at least one source');
  }

  async fetch(req: ListingRequest): Promise<ListingResult> {
    let lastError: AppError | undefined;
    for (const source of this.sources) {
      try {
        return await source.fetch(req);
      } catch (error) {
        lastError = toAppError(error, 'FETCH_FAILED');
        if (!FALL_THROUGH.has(lastError.code) || req.signal?.aborted) throw lastError;
      }
    }
    throw lastError ?? new AppError('FETCH_FAILED', 'No listing source succeeded');
  }
}
