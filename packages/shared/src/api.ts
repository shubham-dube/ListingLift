import { z } from 'zod';
import { MARKETPLACE_CODES } from './marketplaces';
import { ErrorCodeSchema } from './errors';
import {
  IssueSchema,
  KeywordSchema,
  ListingSnapshotSchema,
  ScoreBreakdownSchema,
} from './listing';

export const RUN_STATUSES = ['queued', 'fetching', 'optimizing', 'completed', 'failed'] as const;
export const RunStatusSchema = z.enum(RUN_STATUSES);
export type RunStatus = z.infer<typeof RunStatusSchema>;
export const TERMINAL_STATUSES: readonly RunStatus[] = ['completed', 'failed'];

export const MarketplaceSchema = z.enum(MARKETPLACE_CODES as [string, ...string[]]);

// ---------- requests ----------
export const CreateRunBodySchema = z.object({
  /** ASIN or Amazon product URL. */
  input: z.string().trim().min(1).max(2048),
  /** Overrides the marketplace; when omitted, derived from URL or default. */
  marketplace: MarketplaceSchema.optional(),
  forceRefresh: z.boolean().default(false),
});
export type CreateRunBody = z.input<typeof CreateRunBodySchema>;

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

export const ProductListQuerySchema = PaginationQuerySchema.extend({
  query: z.string().trim().max(100).optional(),
});

export const IdParamSchema = z.object({ id: z.uuid() });

// ---------- responses ----------
export const ProviderCallSchema = z.object({
  id: z.string(),
  operation: z.enum(['fetch_listing', 'generate', 'repair']),
  provider: z.string(),
  model: z.string().nullable(),
  attempt: z.number(),
  status: z.enum(['succeeded', 'failed']),
  errorCode: z.string().nullable(),
  httpStatus: z.number().nullable(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  cacheReadTokens: z.number().nullable(),
  cacheWriteTokens: z.number().nullable(),
  costUsd: z.number().nullable(),
  startedAt: z.string(),
  durationMs: z.number(),
});
export type ProviderCallDto = z.infer<typeof ProviderCallSchema>;

export const RunResultSchema = z.object({
  title: z.string(),
  bullets: z.array(z.string()),
  description: z.string(),
  keywords: z.array(KeywordSchema),
  rationale: z.object({ title: z.string(), bullets: z.string(), description: z.string() }),
  changeSummary: z.string().nullable(),
  issues: z.array(IssueSchema),
  originalScore: z.number(),
  optimizedScore: z.number(),
  scoreBreakdown: ScoreBreakdownSchema.nullable(),
});
export type RunResultDto = z.infer<typeof RunResultSchema>;

export const ProductRefSchema = z.object({
  id: z.string(),
  marketplace: z.string(),
  asin: z.string(),
  title: z.string().nullable(),
});

export const RunSchema = z.object({
  id: z.string(),
  status: RunStatusSchema,
  product: ProductRefSchema,
  forceRefresh: z.boolean(),
  llmProvider: z.string(),
  llmModel: z.string(),
  promptVersion: z.string(),
  snapshot: ListingSnapshotSchema.nullable(),
  result: RunResultSchema.nullable(),
  error: z.object({ code: ErrorCodeSchema, message: z.string() }).nullable(),
  totalCostUsd: z.number().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  providerCalls: z.array(ProviderCallSchema).optional(),
});
export type RunDto = z.infer<typeof RunSchema>;

export const RunSummarySchema = z.object({
  id: z.string(),
  status: RunStatusSchema,
  snapshotId: z.string().nullable(),
  llmProvider: z.string(),
  llmModel: z.string(),
  originalScore: z.number().nullable(),
  optimizedScore: z.number().nullable(),
  errorCode: z.string().nullable(),
  totalCostUsd: z.number().nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  /** True when this run used a different listing snapshot than the previous (older) run. */
  listingChanged: z.boolean(),
});
export type RunSummaryDto = z.infer<typeof RunSummarySchema>;

export const ProductSummarySchema = ProductRefSchema.extend({
  lastRunAt: z.string(),
  runCount: z.number(),
  latestRun: z
    .object({
      id: z.string(),
      status: RunStatusSchema,
      originalScore: z.number().nullable(),
      optimizedScore: z.number().nullable(),
    })
    .nullable(),
});
export type ProductSummaryDto = z.infer<typeof ProductSummarySchema>;

export const ProductDetailSchema = ProductRefSchema.extend({
  createdAt: z.string(),
  lastRunAt: z.string(),
  latestSnapshot: ListingSnapshotSchema.nullable(),
});
export type ProductDetailDto = z.infer<typeof ProductDetailSchema>;

export const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const ProductPageSchema = pageSchema(ProductSummarySchema);
export type ProductPageDto = z.infer<typeof ProductPageSchema>;
export const RunPageSchema = pageSchema(RunSummarySchema);
export type RunPageDto = z.infer<typeof RunPageSchema>;

export const MetaSchema = z.object({
  marketplaces: z.array(z.object({ code: z.string(), label: z.string(), domain: z.string() })),
  defaultMarketplace: z.string(),
  llm: z.object({ provider: z.string(), model: z.string(), promptVersion: z.string() }),
  listingSources: z.array(z.string()),
  snapshotTtlMinutes: z.number(),
  limits: z.record(z.string(), z.number()),
});
export type MetaDto = z.infer<typeof MetaSchema>;
