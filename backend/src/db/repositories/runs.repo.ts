import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { ProviderCallRecord } from '../../lib/call-recorder';
import type { IdGenerator } from '../../lib/runtime';
import type { Db } from '../client';
import { providerCalls, runs, type ProviderCallRow, type RunRow } from '../schema';
import type { Cursor } from './cursor';
import type { Executor } from './products.repo';

const ACTIVE = ['queued', 'fetching', 'optimizing'] as const;

export type NewRun = Pick<RunRow, 'id' | 'productId' | 'forceRefresh' | 'idempotencyKey' | 'llmProvider' | 'llmModel' | 'promptVersion'>;

export type RunResultValues = Pick<
  RunRow,
  | 'optimizedTitle' | 'optimizedBullets' | 'optimizedDescription' | 'keywords' | 'rationale' | 'changeSummary'
  | 'issues' | 'originalScore' | 'optimizedScore' | 'scoreBreakdown'
>;

export interface RunTimelineRow extends RunRow {
  previousSnapshotId: string | null;
}

export class RunsRepository {
  constructor(
    private readonly db: Db,
    private readonly ids: IdGenerator,
  ) {}

  async insert(tx: Executor, run: NewRun, now: Date): Promise<RunRow> {
    const [row] = await tx.insert(runs).values({ ...run, status: 'queued', createdAt: now, updatedAt: now }).returning();
    return row!;
  }

  async findById(id: string): Promise<RunRow | undefined> {
    const [row] = await this.db.select().from(runs).where(eq(runs.id, id)).limit(1);
    return row;
  }

  async findByIdempotencyKey(key: string): Promise<RunRow | undefined> {
    const [row] = await this.db.select().from(runs).where(eq(runs.idempotencyKey, key)).limit(1);
    return row;
  }

  /** Q3: atomic claim — only one worker can move a run out of `queued`. */
  async claim(id: string, now: Date): Promise<RunRow | undefined> {
    const [row] = await this.db
      .update(runs)
      .set({ status: 'fetching', startedAt: now, updatedAt: now })
      .where(and(eq(runs.id, id), eq(runs.status, 'queued')))
      .returning();
    return row;
  }

  async markOptimizing(tx: Executor, id: string, snapshotId: string, now: Date): Promise<boolean> {
    const rows = await tx
      .update(runs)
      .set({ status: 'optimizing', snapshotId, updatedAt: now })
      .where(and(eq(runs.id, id), eq(runs.status, 'fetching')))
      .returning({ id: runs.id });
    return rows.length > 0;
  }

  async complete(tx: Executor, id: string, result: RunResultValues, totalCostUsd: number | null, now: Date): Promise<boolean> {
    const rows = await tx
      .update(runs)
      .set({ ...result, status: 'completed', totalCostUsd, finishedAt: now, updatedAt: now })
      .where(and(eq(runs.id, id), eq(runs.status, 'optimizing')))
      .returning({ id: runs.id });
    return rows.length > 0;
  }

  async fail(tx: Executor, id: string, error: { code: string; message: string }, totalCostUsd: number | null, now: Date): Promise<boolean> {
    const rows = await tx
      .update(runs)
      .set({ status: 'failed', errorCode: error.code, errorMessage: error.message, totalCostUsd, finishedAt: now, updatedAt: now })
      .where(and(eq(runs.id, id), inArray(runs.status, [...ACTIVE])))
      .returning({ id: runs.id });
    return rows.length > 0;
  }

  /** Q11: fail runs whose heartbeat is older than `before`. Returns affected ids. */
  async reapStale(before: Date, now: Date, message: string): Promise<string[]> {
    const rows = await this.db
      .update(runs)
      .set({ status: 'failed', errorCode: 'RUN_TIMEOUT', errorMessage: message, finishedAt: now, updatedAt: now })
      .where(and(inArray(runs.status, [...ACTIVE]), lt(runs.updatedAt, before)))
      .returning({ id: runs.id });
    return rows.map((r) => r.id);
  }

  /**
   * Q9: product timeline with the previous run's snapshot (for "listing changed").
   * Outer columns are written qualified on purpose: Drizzle leaves them unqualified
   * in single-table selects, which would bind them to the subquery's alias.
   */
  async listForProduct(productId: string, limit: number, cursor: Cursor | null): Promise<RunTimelineRow[]> {
    const previous = sql<string | null>`(
      SELECT r2.snapshot_id FROM runs r2
      WHERE r2.product_id = runs.product_id AND r2.snapshot_id IS NOT NULL
        AND (r2.created_at, r2.id) < (runs.created_at, runs.id)
      ORDER BY r2.created_at DESC, r2.id DESC LIMIT 1)`;
    const rows = await this.db
      .select({ run: runs, previousSnapshotId: previous })
      .from(runs)
      .where(
        and(
          eq(runs.productId, productId),
          cursor ? sql`(${runs.createdAt}, ${runs.id}) < (${cursor.at.toISOString()}::timestamptz, ${cursor.id}::uuid)` : undefined,
        ),
      )
      .orderBy(sql`${runs.createdAt} DESC, ${runs.id} DESC`)
      .limit(limit);
    return rows.map((r) => ({ ...r.run, previousSnapshotId: r.previousSnapshotId }));
  }

  async insertCalls(tx: Executor, runId: string, calls: ProviderCallRecord[]): Promise<void> {
    if (!calls.length) return;
    await tx.insert(providerCalls).values(calls.map((c) => ({ ...c, id: this.ids.next(), runId })));
  }

  /** Q10 */
  async listCalls(runId: string): Promise<ProviderCallRow[]> {
    return this.db.select().from(providerCalls).where(eq(providerCalls.runId, runId)).orderBy(asc(providerCalls.startedAt));
  }
}
