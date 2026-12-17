import { z } from 'zod';

/** Stable error codes shared by API and UI. Never rename; add new ones. */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_ASIN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'PRODUCT_NOT_FOUND',
  'FETCH_BLOCKED',
  'FETCH_FAILED',
  'PARSE_FAILED',
  'LLM_FAILED',
  'LLM_OUTPUT_INVALID',
  'RUN_TIMEOUT',
  'INTERNAL',
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

/** Human guidance per code, used by the UI for next actions. */
export const ERROR_HINTS: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Check the input and try again.',
  INVALID_ASIN: 'Enter a 10-character ASIN (e.g. B08N5WRWNW) or paste an Amazon product URL.',
  NOT_FOUND: 'This item no longer exists.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
  PRODUCT_NOT_FOUND: 'Amazon has no product page for this ASIN in the selected marketplace.',
  FETCH_BLOCKED: 'Amazon blocked the request (robot check). Try again shortly.',
  FETCH_FAILED: 'Could not reach Amazon. Try again shortly.',
  PARSE_FAILED: 'The product page did not contain a readable title.',
  LLM_FAILED: 'The AI model did not respond. Try again.',
  LLM_OUTPUT_INVALID: 'The AI returned an unusable result. Try again.',
  RUN_TIMEOUT: 'The run took too long and was stopped. Try again.',
  INTERNAL: 'Something went wrong on our side.',
};
