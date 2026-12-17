import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AppError } from '../../../lib/errors';
import type { LlmProvider, LlmRequest, LlmResponse } from '../llm';

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/** Google Gemini adapter: JSON mode with a response JSON schema. */
export class GeminiProvider implements LlmProvider {
  readonly id = 'gemini';
  readonly model: string;
  private readonly client: GoogleGenAI;

  constructor(private readonly opts: GeminiProviderOptions) {
    this.model = opts.model;
    this.client = new GoogleGenAI({ apiKey: opts.apiKey, httpOptions: { timeout: opts.timeoutMs } });
  }

  async generateJson<T>(request: LlmRequest<T>): Promise<LlmResponse> {
    let response;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents: request.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        config: {
          systemInstruction: request.system,
          responseMimeType: 'application/json',
          responseJsonSchema: z.toJSONSchema(request.schema, { target: 'draft-7' }),
          maxOutputTokens: request.maxOutputTokens,
          abortSignal: request.signal,
        },
      });
    } catch (error) {
      const status = (error as { status?: number }).status;
      const retryable = status === undefined || status === 429 || status >= 500;
      throw new AppError('LLM_FAILED', 'AI provider request failed', { retryable, cause: error });
    }

    const finish = response.candidates?.[0]?.finishReason ?? null;
    if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') {
      throw new AppError('LLM_FAILED', 'The AI model declined this request', { retryable: false });
    }
    if (finish === 'MAX_TOKENS') throw new AppError('LLM_OUTPUT_INVALID', 'The AI response was cut off (max tokens)');

    let data: unknown;
    try {
      data = JSON.parse(response.text ?? '');
    } catch (error) {
      throw new AppError('LLM_OUTPUT_INVALID', 'The AI response was not valid JSON', { cause: error });
    }
    const usage = response.usageMetadata ?? {};
    return {
      data,
      model: response.modelVersion ?? this.model,
      stopReason: finish,
      usage: {
        inputTokens: usage.promptTokenCount ?? 0,
        // Thinking tokens are billed as output.
        outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
        cacheReadTokens: usage.cachedContentTokenCount ?? 0,
        cacheWriteTokens: 0,
      },
    };
  }
}
