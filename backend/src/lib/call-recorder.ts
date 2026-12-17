/** One external call made on behalf of a run (persisted to provider_calls). */
export interface ProviderCallRecord {
  operation: 'fetch_listing' | 'generate' | 'repair';
  provider: string;
  model: string | null;
  attempt: number;
  status: 'succeeded' | 'failed';
  errorCode: string | null;
  httpStatus: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  costUsd: number | null;
  startedAt: Date;
  durationMs: number;
}

export const emptyUsage = {
  inputTokens: null,
  outputTokens: null,
  cacheReadTokens: null,
  cacheWriteTokens: null,
} as const;

/** Collects call records in order; the run service persists them in batches. */
export class CallRecorder {
  private readonly calls: ProviderCallRecord[] = [];
  readonly record = (call: ProviderCallRecord): void => {
    this.calls.push(call);
  };
  /** Returns and clears the records collected so far. */
  drain(): ProviderCallRecord[] {
    return this.calls.splice(0, this.calls.length);
  }
}
