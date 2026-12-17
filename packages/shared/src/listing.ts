import { z } from 'zod';

/** Fixed Amazon copy limits used by the validator, the prompt and the UI counters. */
export const LISTING_LIMITS = {
  titleMaxChars: 200,
  titleMobileChars: 80,
  bulletCount: 5,
  bulletMaxChars: 250,
  bulletMinChars: 20,
  descriptionMaxChars: 2000,
  keywordsMin: 3,
  keywordsMax: 5,
} as const;

export const ListingSnapshotSchema = z.object({
  id: z.string(),
  title: z.string(),
  bullets: z.array(z.string()),
  description: z.string().nullable(),
  brand: z.string().nullable(),
  categoryPath: z.array(z.string()),
  imageUrl: z.string().nullable(),
  extractionWarnings: z.array(z.string()),
  firstSeenAt: z.string(),
  lastSeenAt: z.string(),
});
export type ListingSnapshotDto = z.infer<typeof ListingSnapshotSchema>;

export const KeywordSchema = z.object({
  term: z.string().min(2).max(80),
  rationale: z.string().min(1).max(300),
});

/**
 * The contract the LLM must return. Also converted to JSON Schema for
 * provider-side structured output. Lengths here are hard bounds; Amazon
 * style rules are checked by the validator (softer, explained).
 */
export const OptimizedListingSchema = z.object({
  title: z.string().min(10).max(250),
  bullets: z.array(z.string().min(5).max(400)).length(LISTING_LIMITS.bulletCount),
  description: z.string().min(50).max(2600),
  keywords: z.array(KeywordSchema).min(LISTING_LIMITS.keywordsMin).max(LISTING_LIMITS.keywordsMax),
  rationale: z.object({
    title: z.string().max(600),
    bullets: z.string().max(600),
    description: z.string().max(600),
  }),
  changeSummary: z.string().max(800),
});
export type OptimizedListing = z.infer<typeof OptimizedListingSchema>;

export const IssueSeveritySchema = z.enum(['error', 'warning']);
export const IssueFieldSchema = z.enum(['title', 'bullets', 'description', 'keywords']);
export const IssueSchema = z.object({
  field: IssueFieldSchema,
  rule: z.string(),
  severity: IssueSeveritySchema,
  message: z.string(),
  /** 0-based bullet index when field === 'bullets'. */
  index: z.number().int().optional(),
});
export type Issue = z.infer<typeof IssueSchema>;

export const ScoreDetailSchema = z.object({
  total: z.number().int().min(0).max(100),
  parts: z.array(
    z.object({ key: z.string(), label: z.string(), score: z.number(), max: z.number() }),
  ),
});
export type ScoreDetail = z.infer<typeof ScoreDetailSchema>;

export const ScoreBreakdownSchema = z.object({
  version: z.number().int(),
  original: ScoreDetailSchema,
  optimized: ScoreDetailSchema,
});
export type ScoreBreakdown = z.infer<typeof ScoreBreakdownSchema>;
