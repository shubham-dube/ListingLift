import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Issue, ScoreBreakdown } from '@listinglift/shared';

/** Schema per docs/design/01-database.md. Change both together. */

const tsz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const runStatus = pgEnum('run_status', ['queued', 'fetching', 'optimizing', 'completed', 'failed']);
export const providerOperation = pgEnum('provider_operation', ['fetch_listing', 'generate', 'repair']);
export const providerCallStatus = pgEnum('provider_call_status', ['succeeded', 'failed']);

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey(),
    marketplace: text('marketplace').notNull(),
    asin: text('asin').notNull(),
    title: text('title'),
    createdAt: tsz('created_at').notNull().defaultNow(),
    lastRunAt: tsz('last_run_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('products_marketplace_asin_uidx').on(t.marketplace, t.asin),
    index('products_last_run_idx').on(t.lastRunAt.desc(), t.id.desc()),
    check('products_marketplace_chk', sql`${t.marketplace} ~ '^[A-Z]{2}$'`),
    check('products_asin_chk', sql`${t.asin} ~ '^[A-Z0-9]{10}$'`),
  ],
);

export const listingSnapshots = pgTable(
  'listing_snapshots',
  {
    id: uuid('id').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    contentHash: text('content_hash').notNull(),
    title: text('title').notNull(),
    bullets: text('bullets').array().notNull().default(sql`'{}'::text[]`),
    description: text('description'),
    brand: text('brand'),
    categoryPath: text('category_path').array().notNull().default(sql`'{}'::text[]`),
    imageUrl: text('image_url'),
    extractionWarnings: text('extraction_warnings').array().notNull().default(sql`'{}'::text[]`),
    firstSeenAt: tsz('first_seen_at').notNull().defaultNow(),
    lastSeenAt: tsz('last_seen_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('snapshots_product_hash_uidx').on(t.productId, t.contentHash),
    index('snapshots_product_seen_idx').on(t.productId, t.lastSeenAt.desc()),
    check('snapshots_hash_chk', sql`length(${t.contentHash}) = 64`),
  ],
);

export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    snapshotId: uuid('snapshot_id').references(() => listingSnapshots.id),
    status: runStatus('status').notNull().default('queued'),
    forceRefresh: boolean('force_refresh').notNull().default(false),
    idempotencyKey: text('idempotency_key'),
    llmProvider: text('llm_provider').notNull(),
    llmModel: text('llm_model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    optimizedTitle: text('optimized_title'),
    optimizedBullets: text('optimized_bullets').array(),
    optimizedDescription: text('optimized_description'),
    keywords: jsonb('keywords').$type<{ term: string; rationale: string }[]>(),
    rationale: jsonb('rationale').$type<{ title: string; bullets: string; description: string }>(),
    changeSummary: text('change_summary'),
    issues: jsonb('issues').$type<Issue[]>(),
    originalScore: smallint('original_score'),
    optimizedScore: smallint('optimized_score'),
    scoreBreakdown: jsonb('score_breakdown').$type<ScoreBreakdown>(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    totalCostUsd: numeric('total_cost_usd', { precision: 12, scale: 6, mode: 'number' }),
    createdAt: tsz('created_at').notNull().defaultNow(),
    updatedAt: tsz('updated_at').notNull().defaultNow(),
    startedAt: tsz('started_at'),
    finishedAt: tsz('finished_at'),
  },
  (t) => [
    index('runs_product_created_idx').on(t.productId, t.createdAt.desc(), t.id.desc()),
    index('runs_snapshot_idx').on(t.snapshotId),
    uniqueIndex('runs_idempotency_key_uidx')
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index('runs_active_idx')
      .on(t.updatedAt)
      .where(sql`${t.status} IN ('queued', 'fetching', 'optimizing')`),
    check('runs_original_score_chk', sql`${t.originalScore} IS NULL OR ${t.originalScore} BETWEEN 0 AND 100`),
    check('runs_optimized_score_chk', sql`${t.optimizedScore} IS NULL OR ${t.optimizedScore} BETWEEN 0 AND 100`),
    check(
      'runs_completed_result_chk',
      sql`${t.status} <> 'completed' OR (${t.snapshotId} IS NOT NULL AND ${t.optimizedTitle} IS NOT NULL
        AND ${t.optimizedBullets} IS NOT NULL AND ${t.optimizedDescription} IS NOT NULL
        AND ${t.keywords} IS NOT NULL AND ${t.issues} IS NOT NULL
        AND ${t.originalScore} IS NOT NULL AND ${t.optimizedScore} IS NOT NULL)`,
    ),
    check('runs_failed_error_chk', sql`${t.status} <> 'failed' OR ${t.errorCode} IS NOT NULL`),
    check(
      'runs_finished_at_chk',
      sql`(${t.status} IN ('completed', 'failed')) = (${t.finishedAt} IS NOT NULL)`,
    ),
  ],
);

export const providerCalls = pgTable(
  'provider_calls',
  {
    id: uuid('id').primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    operation: providerOperation('operation').notNull(),
    provider: text('provider').notNull(),
    model: text('model'),
    attempt: smallint('attempt').notNull(),
    status: providerCallStatus('status').notNull(),
    errorCode: text('error_code'),
    httpStatus: smallint('http_status'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    cacheReadTokens: integer('cache_read_tokens'),
    cacheWriteTokens: integer('cache_write_tokens'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6, mode: 'number' }),
    startedAt: tsz('started_at').notNull(),
    durationMs: integer('duration_ms').notNull(),
  },
  (t) => [
    index('provider_calls_run_idx').on(t.runId, t.startedAt),
    check('provider_calls_attempt_chk', sql`${t.attempt} >= 1`),
    check('provider_calls_duration_chk', sql`${t.durationMs} >= 0`),
    check(
      'provider_calls_tokens_chk',
      sql`coalesce(${t.inputTokens}, 0) >= 0 AND coalesce(${t.outputTokens}, 0) >= 0
        AND coalesce(${t.cacheReadTokens}, 0) >= 0 AND coalesce(${t.cacheWriteTokens}, 0) >= 0`,
    ),
    check('provider_calls_cost_chk', sql`${t.costUsd} IS NULL OR ${t.costUsd} >= 0`),
  ],
);

export type ProductRow = typeof products.$inferSelect;
export type SnapshotRow = typeof listingSnapshots.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type ProviderCallRow = typeof providerCalls.$inferSelect;
export type NewProviderCall = typeof providerCalls.$inferInsert;
