import type { FastifyBaseLogger } from 'fastify';
import type { Config } from './config/env';
import { createDb, type DbHandle } from './db/client';
import { ProductsRepository } from './db/repositories/products.repo';
import { RunsRepository } from './db/repositories/runs.repo';
import { SnapshotsRepository } from './db/repositories/snapshots.repo';
import { systemClock, uuidV7Generator, type Clock, type IdGenerator } from './lib/runtime';
import { HistoryService } from './modules/history/history.service';
import {
  DirectHtmlFetcher,
  HtmlListingSource,
  ScraperApiFetcher,
  SourceChain,
  type ListingSource,
} from './modules/listing-source';
import { AnthropicProvider, GeminiProvider, OptimizerService, type LlmProvider } from './modules/optimizer';
import { InProcessDispatcher, type RunDispatcher } from './modules/runs/dispatcher';
import { RunReaper } from './modules/runs/reaper';
import { RunService } from './modules/runs/run.service';

/** Composition root: the only place concrete implementations are chosen. */
export interface Container {
  config: Config;
  dbHandle: DbHandle;
  runService: RunService;
  historyService: HistoryService;
  dispatcher: RunDispatcher;
  reaper: RunReaper;
}

export interface ContainerOverrides {
  listingSource?: ListingSource;
  llm?: LlmProvider;
  clock?: Clock;
  ids?: IdGenerator;
  dbHandle?: DbHandle;
  /** Tests run executions explicitly instead of in the background. */
  dispatcher?: RunDispatcher;
}

export function buildListingSource(config: Config, clock: Clock = systemClock): ListingSource {
  const sources = config.LISTING_SOURCES.map((id) => {
    if (id === 'scraper_html') {
      return new HtmlListingSource(
        new ScraperApiFetcher({
          apiKey: config.SCRAPER_API_KEY ?? '',
          baseUrl: config.SCRAPER_API_BASE_URL,
          timeoutMs: Math.max(config.FETCH_TIMEOUT_MS, 60_000),
          renderJs: config.SCRAPER_RENDER_JS,
          costPerRequestUsd: config.SCRAPER_COST_PER_REQUEST_USD,
        }),
        clock,
      );
    }
    return new HtmlListingSource(new DirectHtmlFetcher(config.FETCH_TIMEOUT_MS), clock);
  });
  return new SourceChain(sources);
}

export function buildLlmProvider(config: Config): LlmProvider {
  if (config.LLM_PROVIDER === 'gemini') {
    return new GeminiProvider({ apiKey: config.GEMINI_API_KEY ?? '', model: config.LLM_MODEL, timeoutMs: config.LLM_TIMEOUT_MS });
  }
  return new AnthropicProvider({
    apiKey: config.ANTHROPIC_API_KEY ?? '',
    model: config.LLM_MODEL,
    effort: config.LLM_EFFORT,
    timeoutMs: config.LLM_TIMEOUT_MS,
  });
}

export function buildContainer(config: Config, logger: FastifyBaseLogger, overrides: ContainerOverrides = {}): Container {
  const clock = overrides.clock ?? systemClock;
  const ids = overrides.ids ?? uuidV7Generator;
  const dbHandle =
    overrides.dbHandle ?? createDb({ url: config.DATABASE_URL, poolMax: config.DATABASE_POOL_MAX, ssl: config.DATABASE_SSL });
  const { db } = dbHandle;

  const products = new ProductsRepository(db);
  const snapshots = new SnapshotsRepository(db);
  const runs = new RunsRepository(db, ids);

  const optimizer = new OptimizerService(overrides.llm ?? buildLlmProvider(config), clock, config.LLM_MAX_OUTPUT_TOKENS);
  const runService = new RunService({
    db,
    products,
    snapshots,
    runs,
    listingSource: overrides.listingSource ?? buildListingSource(config, clock),
    optimizer,
    clock,
    ids,
    logger,
    snapshotTtlMinutes: config.SNAPSHOT_TTL_MINUTES,
    executionTimeoutMs: (config.RUN_STALE_AFTER_SECONDS - 15) * 1000,
  });
  const dispatcher =
    overrides.dispatcher ?? new InProcessDispatcher((id) => runService.execute(id), config.RUN_MAX_CONCURRENCY, logger);
  runService.setDispatcher(dispatcher);

  return {
    config,
    dbHandle,
    runService,
    historyService: new HistoryService(products, snapshots, runs),
    dispatcher,
    reaper: new RunReaper(runs, clock, config.RUN_STALE_AFTER_SECONDS, logger),
  };
}
