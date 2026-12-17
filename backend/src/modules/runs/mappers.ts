import type { ErrorCode, ListingSnapshotDto, ProviderCallDto, RunDto, RunSummaryDto } from '@listinglift/shared';
import type { ProductRow, ProviderCallRow, RunRow, SnapshotRow } from '../../db/schema';
import type { RunTimelineRow } from '../../db/repositories/runs.repo';

export const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function toSnapshotDto(s: SnapshotRow): ListingSnapshotDto {
  return {
    id: s.id,
    title: s.title,
    bullets: s.bullets,
    description: s.description,
    brand: s.brand,
    categoryPath: s.categoryPath,
    imageUrl: s.imageUrl,
    extractionWarnings: s.extractionWarnings,
    firstSeenAt: s.firstSeenAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
  };
}

export function toProviderCallDto(c: ProviderCallRow): ProviderCallDto {
  return {
    id: c.id,
    operation: c.operation,
    provider: c.provider,
    model: c.model,
    attempt: c.attempt,
    status: c.status,
    errorCode: c.errorCode,
    httpStatus: c.httpStatus,
    inputTokens: c.inputTokens,
    outputTokens: c.outputTokens,
    cacheReadTokens: c.cacheReadTokens,
    cacheWriteTokens: c.cacheWriteTokens,
    costUsd: c.costUsd,
    startedAt: c.startedAt.toISOString(),
    durationMs: c.durationMs,
  };
}

export function toRunDto(run: RunRow, product: ProductRow, snapshot: SnapshotRow | undefined, calls?: ProviderCallRow[]): RunDto {
  const completed = run.status === 'completed';
  return {
    id: run.id,
    status: run.status,
    product: { id: product.id, marketplace: product.marketplace, asin: product.asin, title: product.title },
    forceRefresh: run.forceRefresh,
    llmProvider: run.llmProvider,
    llmModel: run.llmModel,
    promptVersion: run.promptVersion,
    snapshot: snapshot ? toSnapshotDto(snapshot) : null,
    result:
      completed && run.optimizedTitle && run.optimizedBullets && run.optimizedDescription
        ? {
            title: run.optimizedTitle,
            bullets: run.optimizedBullets,
            description: run.optimizedDescription,
            keywords: run.keywords ?? [],
            rationale: run.rationale ?? { title: '', bullets: '', description: '' },
            changeSummary: run.changeSummary,
            issues: run.issues ?? [],
            originalScore: run.originalScore ?? 0,
            optimizedScore: run.optimizedScore ?? 0,
            scoreBreakdown: run.scoreBreakdown,
          }
        : null,
    error: run.status === 'failed' && run.errorCode ? { code: run.errorCode as ErrorCode, message: run.errorMessage ?? '' } : null,
    totalCostUsd: run.totalCostUsd,
    createdAt: run.createdAt.toISOString(),
    startedAt: iso(run.startedAt),
    finishedAt: iso(run.finishedAt),
    ...(calls ? { providerCalls: calls.map(toProviderCallDto) } : {}),
  };
}

export function toRunSummaryDto(run: RunTimelineRow): RunSummaryDto {
  return {
    id: run.id,
    status: run.status,
    snapshotId: run.snapshotId,
    llmProvider: run.llmProvider,
    llmModel: run.llmModel,
    originalScore: run.originalScore,
    optimizedScore: run.optimizedScore,
    errorCode: run.errorCode,
    totalCostUsd: run.totalCostUsd,
    createdAt: run.createdAt.toISOString(),
    finishedAt: iso(run.finishedAt),
    listingChanged: Boolean(run.snapshotId && run.previousSnapshotId && run.snapshotId !== run.previousSnapshotId),
  };
}
