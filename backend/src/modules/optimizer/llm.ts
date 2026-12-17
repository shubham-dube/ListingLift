import type { z } from 'zod';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmRequest<T> {
  system: string;
  messages: LlmMessage[];
  /** Structural schema sent to the provider for constrained JSON output. */
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface LlmResponse {
  /** Parsed JSON (untrusted: validate with the strict schema). */
  data: unknown;
  /** Model actually served (may differ from requested after a server-side fallback). */
  model: string;
  stopReason: string | null;
  usage: TokenUsage;
}

/** Port implemented by each provider adapter. Adapters throw AppError('LLM_FAILED' | 'LLM_OUTPUT_INVALID'). */
export interface LlmProvider {
  readonly id: string;
  readonly model: string;
  generateJson<T>(request: LlmRequest<T>): Promise<LlmResponse>;
}
