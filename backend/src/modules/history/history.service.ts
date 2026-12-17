import type { ProductDetailDto, ProductPageDto, RunPageDto } from '@listinglift/shared';
import { decodeCursor, encodeCursor } from '../../db/repositories/cursor';
import type { ProductsRepository } from '../../db/repositories/products.repo';
import type { RunsRepository } from '../../db/repositories/runs.repo';
import type { SnapshotsRepository } from '../../db/repositories/snapshots.repo';
import { AppError } from '../../lib/errors';
import { toRunSummaryDto, toSnapshotDto } from '../runs/mappers';
import type { RunStatus } from '@listinglift/shared';

/** Read models for the history views (US-4). */
export class HistoryService {
  constructor(
    private readonly products: ProductsRepository,
    private readonly snapshots: SnapshotsRepository,
    private readonly runs: RunsRepository,
  ) {}

  async listProducts(opts: { query?: string; limit: number; cursor?: string }): Promise<ProductPageDto> {
    const rows = await this.products.list({ query: opts.query || undefined, limit: opts.limit + 1, cursor: decodeCursor(opts.cursor) });
    const page = rows.slice(0, opts.limit);
    const last = page.at(-1);
    return {
      items: page.map((p) => ({
        id: p.id,
        marketplace: p.marketplace,
        asin: p.asin,
        title: p.title,
        lastRunAt: p.lastRunAt.toISOString(),
        runCount: p.runCount,
        latestRun: p.latestRunId
          ? { id: p.latestRunId, status: p.latestRunStatus as RunStatus, originalScore: p.latestOriginalScore, optimizedScore: p.latestOptimizedScore }
          : null,
      })),
      nextCursor: rows.length > opts.limit && last ? encodeCursor(last.lastRunAt, last.id) : null,
    };
  }

  async getProduct(id: string): Promise<ProductDetailDto> {
    const product = await this.products.findById(id);
    if (!product) throw new AppError('NOT_FOUND', 'Product not found');
    const snapshot = await this.snapshots.latestForProduct(id);
    return {
      id: product.id,
      marketplace: product.marketplace,
      asin: product.asin,
      title: product.title,
      createdAt: product.createdAt.toISOString(),
      lastRunAt: product.lastRunAt.toISOString(),
      latestSnapshot: snapshot ? toSnapshotDto(snapshot) : null,
    };
  }

  async listRuns(productId: string, opts: { limit: number; cursor?: string }): Promise<RunPageDto> {
    const product = await this.products.findById(productId);
    if (!product) throw new AppError('NOT_FOUND', 'Product not found');
    const rows = await this.runs.listForProduct(productId, opts.limit + 1, decodeCursor(opts.cursor));
    const page = rows.slice(0, opts.limit);
    const last = page.at(-1);
    return {
      items: page.map(toRunSummaryDto),
      nextCursor: rows.length > opts.limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }
}
