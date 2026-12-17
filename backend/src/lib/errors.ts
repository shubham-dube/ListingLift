import type { ErrorCode } from '@listinglift/shared';

const DEFAULT_STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  INVALID_ASIN: 400,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

const RETRYABLE: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'RATE_LIMITED',
  'FETCH_BLOCKED',
  'FETCH_FAILED',
  'LLM_FAILED',
  'LLM_OUTPUT_INVALID',
  'RUN_TIMEOUT',
]);

export interface AppErrorOptions {
  status?: number;
  retryable?: boolean;
  details?: unknown;
  cause?: unknown;
}

/**
 * The single error type crossing module boundaries. `code` is the stable
 * contract with clients; `message` must be safe to show to users.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = options.status ?? DEFAULT_STATUS[code] ?? 500;
    this.retryable = options.retryable ?? RETRYABLE.has(code);
    this.details = options.details;
  }
}

export const isAppError = (error: unknown): error is AppError => error instanceof AppError;

export function toAppError(error: unknown, fallback: ErrorCode = 'INTERNAL'): AppError {
  if (isAppError(error)) return error;
  return new AppError(fallback, 'Unexpected error', { cause: error });
}
