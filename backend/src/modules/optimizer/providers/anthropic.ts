import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AppError } from '../../../lib/errors';
import type { LlmProvider, LlmRequest, LlmResponse } from '../llm';

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  effort: 'low' | 'medium' | 'high';
  timeoutMs: number;
  /** Server-side refusal fallback (re-runs a declined request on a fallback model). */
  refusalFallback?: boolean;
}

/**
 * Anthropic Messages API adapter: structured JSON output (output_config.format),
 * adaptive thinking controlled by `effort`, SDK-level retries for 429/5xx.
 */
export class AnthropicProvider implements LlmProvider {
  readonly id = 'anthropic';
  readonly model: string;
  private readonly client: Anthropic;

  constructor(private readonly opts: AnthropicProviderOptions) {
    this.model = opts.model;
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: opts.timeoutMs, maxRetries: 2 });
  }

  async generateJson<T>(request: LlmRequest<T>): Promise<LlmResponse> {
    const fallback = this.opts.refusalFallback ?? true;
    let response;
    try {
      response = await this.client.beta.messages.parse(
        {
          model: this.model,
          max_tokens: request.maxOutputTokens,
          system: request.system,
          messages: request.messages,
          output_config: { effort: this.opts.effort, format: betaZodOutputFormat(request.schema) },
          ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
        },
        { signal: request.signal },
      );
    } catch (error) {
      throw mapAnthropicError(error);
    }

    if (response.stop_reason === 'refusal') {
      throw new AppError('LLM_FAILED', 'The AI model declined this request', { retryable: false });
    }
    if (response.stop_reason === 'max_tokens') {
      throw new AppError('LLM_OUTPUT_INVALID', 'The AI response was cut off (max tokens)');
    }
    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    const data = response.parsed_output ?? safeJson(text);
    if (data === undefined) throw new AppError('LLM_OUTPUT_INVALID', 'The AI response was not valid JSON');

    const usage = response.usage;
    return {
      data,
      model: response.model,
      stopReason: response.stop_reason,
      usage: {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      },
    };
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function mapAnthropicError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AppError('LLM_FAILED', 'AI provider rejected the API key', { retryable: false, cause: error });
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new AppError('LLM_FAILED', 'AI provider rejected the request', { retryable: false, cause: error });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AppError('LLM_FAILED', 'AI provider is rate limiting requests', { cause: error });
  }
  if (error instanceof Anthropic.APIError || error instanceof Anthropic.APIConnectionError) {
    return new AppError('LLM_FAILED', 'AI provider request failed', { cause: error });
  }
  // The SDK throws plain errors when structured output fails to parse/validate.
  return new AppError('LLM_OUTPUT_INVALID', 'The AI response could not be parsed', { cause: error });
}
