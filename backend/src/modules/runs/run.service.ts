import { DEFAULT_MARKETPLACE, ERROR_HINTS, parseAsinInput, type MarketplaceCode, type RunDto } from '@listinglift/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client';
import type { ProductsRepository } from '../../db/repositories/products.repo';
import type { RunsRepository } from '../../db/repositories/runs.repo';
import type { SnapshotsRepository } from '../../db/repositories/snapshots.repo';
import type { SnapshotRow } from '../../db/schema';
import { CallRecorder, type ProviderCallRecord } from '../../lib/call-recorder';
import { AppError, toAppError } from '../../lib/errors';
import { sha256Hex, type Clock, type IdGenerator } from '../../lib/runtime';
import type { ListingSource, ParsedListing } from '../listing-source';
import type { OptimizerService } from '../optimizer';
import type { RunDispatcher } from './dispatcher';
import { toRunDto } from './mappers';

export interface RunServiceDeps {
  db: Db;
  products: ProductsRepository;
  snapshots: SnapshotsRepository;
  runs: RunsRepository;
  listingSource: ListingSource;
  optimizer: OptimizerService;
  clock: Clock;
  ids: IdGenerator;
  logger: FastifyBaseLogger;
  snapshotTtlMinutes: number;
  /** Hard cap for one execution; must be below the reaper's stale threshold. */
  executionTimeoutMs: number;
}

export interface CreateRunInput {
  input: string;
  marketplace?: MarketplaceCode;
  forceRefresh?: boolean;
  idempotencyKey?: string;
}

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === '23505';

export const snapshotHash = (l: ParsedListing): string =>
  sha256Hex(JSON.stringify([l.title, l.bullets, l.description, l.brand, l.categoryPath, l.imageUrl]));

/** Orchestrates a run: create → claim → fetch/cache → optimize → persist (architecture §4). */
export class RunService {
  private dispatcher?: RunDispatcher;

  constructor(private readonly deps: RunServiceDeps) {}

  setDispatcher(dispatcher: RunDispatcher): void {
    this.dispatcher = dispatcher;
  }

  async create(req: CreateRunInput): Promise<{ run: RunDto; created: boolean }> {
    const parsed = parseAsinInput(req.input);
    if (!parsed) throw new AppError('INVALID_ASIN', ERROR_HINTS.INVALID_ASIN);
    const marketplace = req.marketplace ?? parsed.marketplace ?? DEFAULT_MARKETPLACE;

    if (req.idempotencyKey) {
      const existing = await this.deps.runs.findByIdempotencyKey(req.idempotencyKey);
      if (existing) return { run: await this.getRun(existing.id), created: false };
    }

    const now = this.deps.clock.now();
    let runId: string;
    try {
      runId = await this.deps.db.transaction(async (tx) => {
        const product = await this.deps.products.upsertForRun(tx, { id: this.deps.ids.next(), marketplace, asin: parsed.asin, now });
        const run = await this.deps.runs.insert(
          tx,
          {
            id: this.deps.ids.next(),
            productId: product.id,
            forceRefresh: req.forceRefresh ?? false,
            idempotencyKey: req.idempotencyKey ?? null,
            llmProvider: this.deps.optimizer.provider,
            llmModel: this.deps.optimizer.model,
            promptVersion: this.deps.optimizer.promptVersion,
          },
          now,
        );
        return run.id;
      });
    } catch (error) {
      if (req.idempotencyKey && isUniqueViolation(error)) {
        const existing = await this.deps.runs.findByIdempotencyKey(req.idempotencyKey);
        if (existing) return { run: await this.getRun(existing.id), created: false };
      }
      throw error;
    }

    this.dispatcher?.dispatch(runId);
    return { run: await this.getRun(runId), created: true };
  }

  async retry(runId: string, idempotencyKey?: string): Promise<{ run: RunDto; created: boolean }> {
    const run = await this.deps.runs.findById(runId);
    if (!run) throw new AppError('NOT_FOUND', 'Run not found');
    const product = await this.deps.products.findById(run.productId);
    if (!product) throw new AppError('NOT_FOUND', 'Product not found');
    return this.create({ input: product.asin, marketplace: product.marketplace as MarketplaceCode, forceRefresh: run.forceRefresh, idempotencyKey });
  }

  async getRun(runId: string, withCalls = false): Promise<RunDto> {
    const run = await this.deps.runs.findById(runId);
    if (!run) throw new AppError('NOT_FOUND', 'Run not found');
    const [product, snapshot, calls] = await Promise.all([
      this.deps.products.findById(run.productId),
      run.snapshotId ? this.deps.snapshots.findById(run.snapshotId) : Promise.resolve(undefined),
      withCalls ? this.deps.runs.listCalls(run.id) : Promise.resolve(undefined),
    ]);
    if (!product) throw new AppError('NOT_FOUND', 'Product not found');
    return toRunDto(run, product, snapshot, calls);
  }

  /** Executes one run end-to-end. Safe to call more than once (atomic claim). */
  async execute(runId: string): Promise<void> {
    const { clock, runs, logger } = this.deps;
    const run = await runs.claim(runId, clock.now());
    if (!run) return; // already claimed, finished or reaped
    const log = logger.child({ runId });
    const product = await this.deps.products.findById(run.productId);
    if (!product) return;

    const recorder = new CallRecorder();
    let totalCost: number | null = null;
    const persistCalls = async (tx: Parameters<Parameters<Db['transaction']>[0]>[0]) => {
      const calls = recorder.drain();
      totalCost = addCosts(totalCost, calls);
      await runs.insertCalls(tx, run.id, calls);
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new AppError('RUN_TIMEOUT', 'Run exceeded its time budget')), this.deps.executionTimeoutMs);
    timer.unref();

    try {
      const marketplace = product.marketplace as MarketplaceCode;
      // 1. Listing snapshot (cache or fetch)
      let snapshot: SnapshotRow | undefined;
      if (!run.forceRefresh && this.deps.snapshotTtlMinutes > 0) {
        const since = new Date(clock.now().getTime() - this.deps.snapshotTtlMinutes * 60_000);
        snapshot = await this.deps.snapshots.findFresh(product.id, since);
      }
      if (snapshot) {
        log.info({ snapshotId: snapshot.id }, 'using cached listing snapshot');
        await this.deps.db.transaction(async (tx) => {
          await runs.markOptimizing(tx, run.id, snapshot!.id, clock.now());
        });
      } else {
        const { listing, source } = await this.deps.listingSource.fetch({ asin: product.asin, marketplace, signal: controller.signal, record: recorder.record });
        log.info({ source, warnings: listing.warnings }, 'listing fetched');
        snapshot = await this.deps.db.transaction(async (tx) => {
          const saved = await this.deps.snapshots.upsert(
            tx,
            {
              id: this.deps.ids.next(),
              productId: product.id,
              contentHash: snapshotHash(listing),
              title: listing.title,
              bullets: listing.bullets,
              description: listing.description,
              brand: listing.brand,
              categoryPath: listing.categoryPath,
              imageUrl: listing.imageUrl,
              extractionWarnings: listing.warnings,
            },
            clock.now(),
          );
          await this.deps.products.setTitle(tx, product.id, listing.title);
          await persistCalls(tx);
          await runs.markOptimizing(tx, run.id, saved.id, clock.now());
          return saved;
        });
      }

      // 2. Optimize
      const result = await this.deps.optimizer.optimize({
        marketplace,
        listing: { title: snapshot.title, bullets: snapshot.bullets, description: snapshot.description, brand: snapshot.brand, categoryPath: snapshot.categoryPath },
        signal: controller.signal,
        record: recorder.record,
      });

      // 3. Persist result
      const saved = await this.deps.db.transaction(async (tx) => {
        await persistCalls(tx);
        return runs.complete(
          tx,
          run.id,
          {
            optimizedTitle: result.output.title,
            optimizedBullets: result.output.bullets,
            optimizedDescription: result.output.description,
            keywords: result.output.keywords,
            rationale: result.output.rationale,
            changeSummary: result.output.changeSummary,
            issues: result.issues,
            originalScore: result.originalScore,
            optimizedScore: result.optimizedScore,
            scoreBreakdown: result.scoreBreakdown,
          },
          totalCost,
          clock.now(),
        );
      });
      if (!saved) log.warn('run was no longer active when completing (reaped?)');
      else log.info({ originalScore: result.originalScore, optimizedScore: result.optimizedScore, costUsd: totalCost }, 'run completed');
    } catch (error) {
      const appError = controller.signal.aborted && controller.signal.reason instanceof AppError ? controller.signal.reason : toAppError(error);
      log[appError.code === 'INTERNAL' ? 'error' : 'warn']({ err: error, code: appError.code }, 'run failed');
      const message = appError.code === 'INTERNAL' ? ERROR_HINTS.INTERNAL : appError.message;
      await this.deps.db.transaction(async (tx) => {
        await persistCalls(tx);
        await runs.fail(tx, run.id, { code: appError.code, message }, totalCost, clock.now());
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

function addCosts(total: number | null, calls: ProviderCallRecord[]): number | null {
  let sum = total;
  for (const call of calls) {
    if (call.costUsd !== null) sum = Math.round(((sum ?? 0) + call.costUsd) * 1e6) / 1e6;
  }
  return sum;
}
