import { eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { products, type ProductRow } from '../schema';
import type { Cursor } from './cursor';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Executor = Db | Tx;

export interface ProductListRow {
  id: string;
  marketplace: string;
  asin: string;
  title: string | null;
  lastRunAt: Date;
  runCount: number;
  latestRunId: string | null;
  latestRunStatus: string | null;
  latestOriginalScore: number | null;
  latestOptimizedScore: number | null;
}

export class ProductsRepository {
  constructor(private readonly db: Db) {}

  /** Q1: identity upsert that also bumps last_run_at (history ordering). */
  async upsertForRun(tx: Executor, values: { id: string; marketplace: string; asin: string; now: Date }): Promise<ProductRow> {
    const [row] = await tx
      .insert(products)
      .values({ id: values.id, marketplace: values.marketplace, asin: values.asin, createdAt: values.now, lastRunAt: values.now })
      .onConflictDoUpdate({ target: [products.marketplace, products.asin], set: { lastRunAt: values.now } })
      .returning();
    return row!;
  }

  async setTitle(tx: Executor, id: string, title: string): Promise<void> {
    await tx.update(products).set({ title }).where(eq(products.id, id));
  }

  async findById(id: string): Promise<ProductRow | undefined> {
    const [row] = await this.db.select().from(products).where(eq(products.id, id)).limit(1);
    return row;
  }

  /** Q8: history list, newest activity first, optional search, keyset pagination. */
  async list(opts: { query?: string; limit: number; cursor: Cursor | null }): Promise<ProductListRow[]> {
    const search = opts.query ? `%${opts.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const rows = await this.db.execute<{
      id: string; marketplace: string; asin: string; title: string | null; last_run_at: Date | string;
      run_count: number | string; latest_run_id: string | null; latest_run_status: string | null;
      latest_original_score: number | null; latest_optimized_score: number | null;
    }>(sql`
      SELECT p.id, p.marketplace, p.asin, p.title, p.last_run_at,
             rc.run_count, lr.id AS latest_run_id, lr.status AS latest_run_status,
             lr.original_score AS latest_original_score, lr.optimized_score AS latest_optimized_score
      FROM products p
      LEFT JOIN LATERAL (
        SELECT r.id, r.status, r.original_score, r.optimized_score FROM runs r
        WHERE r.product_id = p.id ORDER BY r.created_at DESC, r.id DESC LIMIT 1
      ) lr ON true
      LEFT JOIN LATERAL (SELECT count(*)::int AS run_count FROM runs r WHERE r.product_id = p.id) rc ON true
      WHERE (${search}::text IS NULL OR (p.asin || ' ' || coalesce(p.title, '')) ILIKE ${search})
        AND (${opts.cursor?.at.toISOString() ?? null}::timestamptz IS NULL
             OR (p.last_run_at, p.id) < (${opts.cursor?.at.toISOString() ?? null}::timestamptz, ${opts.cursor?.id ?? null}::uuid))
      ORDER BY p.last_run_at DESC, p.id DESC
      LIMIT ${opts.limit}
    `);
    return rows.map((r) => ({
      id: r.id,
      marketplace: r.marketplace,
      asin: r.asin,
      title: r.title,
      lastRunAt: new Date(r.last_run_at),
      runCount: Number(r.run_count),
      latestRunId: r.latest_run_id,
      latestRunStatus: r.latest_run_status,
      latestOriginalScore: r.latest_original_score,
      latestOptimizedScore: r.latest_optimized_score,
    }));
  }
}
