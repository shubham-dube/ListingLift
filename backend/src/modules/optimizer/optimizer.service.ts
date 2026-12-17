import { z } from 'zod';
import {
  OptimizedListingSchema,
  type Issue,
  type MarketplaceCode,
  type OptimizedListing,
  type ScoreBreakdown,
} from '@listinglift/shared';
import type { ProviderCallRecord } from '../../lib/call-recorder';
import { AppError, toAppError } from '../../lib/errors';
import type { Clock } from '../../lib/runtime';
import { factDriftIssues } from './fact-check';
import type { LlmMessage, LlmProvider } from './llm';
import { computeCostUsd } from './pricing';
import { PROMPT_VERSION, buildRepairPrompt, buildSystemPrompt, buildUserPrompt } from './prompts/v1';
import { SCORER_VERSION, scoreListing } from './scorer';
import { countErrors, validateCopy, validateKeywords, type ListingCopy } from './validator/validate';

/**
 * Structural schema sent to the provider. Length/count rules are deliberately
 * NOT here: provider-side schema support for them varies, and we want the raw
 * answer back so our validator can explain problems and drive the repair.
 */
export const LlmOutputSchema = z.object({
  title: z.string(),
  bullets: z.array(z.string()),
  description: z.string(),
  keywords: z.array(z.object({ term: z.string(), rationale: z.string() })),
  rationale: z.object({ title: z.string(), bullets: z.string(), description: z.string() }),
  changeSummary: z.string(),
});

export interface OptimizeInput {
  marketplace: MarketplaceCode;
  listing: ListingCopy & { brand: string | null; categoryPath: string[] };
  signal?: AbortSignal;
  record?: (call: ProviderCallRecord) => void;
}

export interface OptimizeResult {
  output: OptimizedListing;
  issues: Issue[];
  originalScore: number;
  optimizedScore: number;
  scoreBreakdown: ScoreBreakdown;
  promptVersion: string;
}

interface Candidate {
  raw: unknown;
  output: OptimizedListing | null;
  problems: Array<Issue | string>;
  errorCount: number;
}

export class OptimizerService {
  readonly promptVersion = PROMPT_VERSION;

  constructor(
    private readonly llm: LlmProvider,
    private readonly clock: Clock,
    private readonly maxOutputTokens: number,
  ) {}

  get provider(): string {
    return this.llm.id;
  }
  get model(): string {
    return this.llm.model;
  }

  async optimize(input: OptimizeInput): Promise<OptimizeResult> {
    const system = buildSystemPrompt();
    const messages: LlmMessage[] = [{ role: 'user', content: buildUserPrompt({ marketplace: input.marketplace, ...input.listing }) }];

    let best = await this.attempt('generate', system, messages, input);
    if (best.errorCount > 0) {
      // One repair round with the concrete problems (architecture §6.2 step 5).
      const repairMessages: LlmMessage[] = [
        ...messages,
        { role: 'assistant', content: JSON.stringify(best.raw) },
        { role: 'user', content: buildRepairPrompt(best.raw, best.problems) },
      ];
      try {
        const repaired = await this.attempt('repair', system, repairMessages, input);
        if (repaired.output && (!best.output || repaired.errorCount <= best.errorCount)) best = repaired;
      } catch (error) {
        if (!best.output) throw error;
      }
    }
    if (!best.output) {
      throw new AppError('LLM_OUTPUT_INVALID', 'The AI returned an unusable result', { details: { problems: best.problems.slice(0, 10) } });
    }
    return this.finalize(input, best.output);
  }

  private finalize(input: OptimizeInput, output: OptimizedListing): OptimizeResult {
    const original: ListingCopy = input.listing;
    const optimized: ListingCopy = { title: output.title, bullets: output.bullets, description: output.description };
    const issues = [
      ...validateCopy(optimized, input.listing.brand),
      ...validateKeywords(output.keywords, original),
      ...factDriftIssues(original, optimized),
    ];
    const originalScore = scoreListing(original, validateCopy(original, input.listing.brand));
    const optimizedScore = scoreListing(optimized, issues.filter((i) => i.field !== 'keywords'));
    return {
      output,
      issues,
      originalScore: originalScore.total,
      optimizedScore: optimizedScore.total,
      scoreBreakdown: { version: SCORER_VERSION, original: originalScore, optimized: optimizedScore },
      promptVersion: PROMPT_VERSION,
    };
  }

  /** One provider call: generate → strict-parse → validate. Records the call. */
  private async attempt(
    operation: 'generate' | 'repair',
    system: string,
    messages: LlmMessage[],
    input: OptimizeInput,
  ): Promise<Candidate> {
    const startedAt = this.clock.now();
    const durationMs = () => Math.max(0, this.clock.now().getTime() - startedAt.getTime());
    let response;
    try {
      response = await this.llm.generateJson({ system, messages, schema: LlmOutputSchema, maxOutputTokens: this.maxOutputTokens, signal: input.signal });
    } catch (error) {
      const appError = toAppError(error, 'LLM_FAILED');
      input.record?.({
        operation, provider: this.llm.id, model: this.llm.model, attempt: 1, status: 'failed', errorCode: appError.code,
        httpStatus: null, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null,
        costUsd: null, startedAt, durationMs: durationMs(),
      });
      throw appError;
    }

    const parsed = OptimizedListingSchema.safeParse(response.data);
    const schemaProblems = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join('.') || 'output'}: ${i.message}`);
    const issues = parsed.success
      ? [
          ...validateCopy({ title: parsed.data.title, bullets: parsed.data.bullets, description: parsed.data.description }, input.listing.brand),
          ...validateKeywords(parsed.data.keywords, input.listing),
        ]
      : [];
    const errorCount = schemaProblems.length + countErrors(issues);

    input.record?.({
      operation, provider: this.llm.id, model: response.model, attempt: 1,
      status: parsed.success ? 'succeeded' : 'failed',
      errorCode: parsed.success ? null : 'LLM_OUTPUT_INVALID',
      httpStatus: null,
      ...response.usage,
      costUsd: computeCostUsd(this.llm.id, response.model, response.usage),
      startedAt,
      durationMs: durationMs(),
    });

    return {
      raw: response.data,
      output: parsed.success ? parsed.data : null,
      problems: [...schemaProblems, ...issues.filter((i) => i.severity === 'error')],
      errorCount,
    };
  }
}
