'use client';

import type { RunSummaryDto } from '@listinglift/shared';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronRight, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { amazonUrl, formatDateTime, formatUsd, marketplaceDomain, timeAgo } from '@/lib/format';
import { ScorePill } from './score';
import { Badge, Button, Skeleton } from './ui/primitives';

export function ProductHistory({ id }: { id: string }) {
  const router = useRouter();
  const product = useQuery({ queryKey: ['product', id], queryFn: () => api.getProduct(id) });
  const runs = useInfiniteQuery({
    queryKey: ['product-runs', id],
    queryFn: ({ pageParam }) => api.listProductRuns(id, { cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keep polling while the newest run is still in progress.
    refetchInterval: (q) => {
      const first = q.state.data?.pages[0]?.items[0];
      return first && (first.status === 'completed' || first.status === 'failed') ? false : 2000;
    },
  });
  const optimize = useMutation({
    mutationFn: (forceRefresh: boolean) =>
      api.createRun({ input: product.data!.asin, marketplace: product.data!.marketplace, forceRefresh }, crypto.randomUUID()),
    onSuccess: (run) => router.push(`/runs/${run.id}`),
  });

  if (product.isError) {
    const err = product.error instanceof ApiError ? product.error : null;
    return (
      <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
        <p className="font-medium">{err?.status === 404 ? 'Product not found' : 'Could not load this product'}</p>
        <Link href="/history" className="mt-3 inline-block text-sm text-indigo-600 hover:underline">
          Back to history
        </Link>
      </div>
    );
  }

  const p = product.data;
  const snap = p?.latestSnapshot;
  const items = runs.data?.pages.flatMap((pg) => pg.items) ?? [];
  const scored = items.filter((r) => r.optimizedScore != null).reverse();

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <nav className="muted text-sm">
        <Link href="/history" className="hover:text-stone-900 dark:hover:text-white">
          History
        </Link>{' '}
        / <span className="font-mono">{p?.asin ?? '…'}</span>
      </nav>

      <header className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 dark:border-white/8">
          {snap?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={snap.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
          ) : (
            <Skeleton className="size-full" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {p ? (
            <>
              <h1 className="line-clamp-2 text-lg leading-snug font-semibold">{p.title ?? `ASIN ${p.asin}`}</h1>
              <p className="muted mt-1.5 flex flex-wrap gap-x-3 text-sm">
                <span className="font-mono text-stone-700 dark:text-stone-300">{p.asin}</span>
                <span>{marketplaceDomain(p.marketplace)}</span>
                {snap?.brand && <span>{snap.brand}</span>}
                <span>first optimized {timeAgo(p.createdAt)}</span>
                <a href={amazonUrl(p.marketplace, p.asin)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:text-indigo-600">
                  Amazon <ArrowUpRight className="size-3" />
                </a>
              </p>
            </>
          ) : (
            <div className="space-y-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" disabled={!p || optimize.isPending} onClick={() => optimize.mutate(false)}>
            {optimize.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} Optimize again
          </Button>
          <Button size="sm" disabled={!p || optimize.isPending} onClick={() => optimize.mutate(true)} title="Fetch the live listing again first">
            <RefreshCw className="size-3.5" /> Re-fetch
          </Button>
        </div>
      </header>

      {scored.length >= 2 && <ScoreTrend runs={scored} />}

      <section aria-labelledby="timeline">
        <h2 id="timeline" className="label mb-3">
          Runs
        </h2>
        {runs.isPending ? (
          <Skeleton className="h-40 w-full rounded-xl" />
        ) : (
          <ol className="relative flex flex-col gap-2 border-l border-stone-200 pl-5 dark:border-white/10">
            {items.map((run) => (
              <TimelineItem key={run.id} run={run} />
            ))}
          </ol>
        )}
        {runs.hasNextPage && (
          <Button className="mt-3" onClick={() => runs.fetchNextPage()} disabled={runs.isFetchingNextPage}>
            Load older runs
          </Button>
        )}
      </section>
    </div>
  );
}

function TimelineItem({ run }: { run: RunSummaryDto }) {
  const dot =
    run.status === 'completed' ? 'bg-emerald-500' : run.status === 'failed' ? 'bg-rose-500' : 'bg-indigo-500 animate-pulse';
  return (
    <li className="relative">
      <span className={cn('absolute top-5 -left-[25px] size-2.5 rounded-full ring-4 ring-stone-50 dark:ring-[#0c0c0e]', dot)} />
      <Link
        href={`/runs/${run.id}`}
        className="card group flex items-center gap-4 px-4 py-3 transition-colors hover:border-indigo-300 dark:hover:border-indigo-400/40"
      >
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium" title={formatDateTime(run.createdAt)}>
              {timeAgo(run.createdAt)}
            </span>
            {run.status === 'failed' ? (
              <Badge tone="bad">{run.errorCode ?? 'failed'}</Badge>
            ) : run.status !== 'completed' ? (
              <Badge tone="accent">{run.status}</Badge>
            ) : null}
            {run.listingChanged && (
              <Badge tone="ok" title="The Amazon listing was different from the one used in the previous run">
                Listing changed on Amazon
              </Badge>
            )}
          </p>
          <p className="muted mt-0.5 flex flex-wrap gap-x-3 font-mono text-xs">
            <span>{run.llmModel}</span>
            <span>{formatUsd(run.totalCostUsd)}</span>
            <span>{formatDateTime(run.createdAt)}</span>
          </p>
        </div>
        <ScorePill from={run.originalScore} to={run.optimizedScore} />
        <ChevronRight className="size-4 text-stone-300 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/** Small SVG chart of original vs optimized score across completed runs (oldest → newest). */
function ScoreTrend({ runs }: { runs: RunSummaryDto[] }) {
  const w = 600;
  const h = 120;
  const pad = 12;
  const x = (i: number) => pad + (i * (w - 2 * pad)) / Math.max(1, runs.length - 1);
  const y = (v: number) => h - pad - (v / 100) * (h - 2 * pad);
  const line = (key: 'originalScore' | 'optimizedScore') =>
    runs.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[key] ?? 0).toFixed(1)}`).join(' ');
  return (
    <section className="card p-4" aria-label="Score trend">
      <div className="mb-2 flex items-center gap-4 text-xs">
        <span className="label">Score over time</span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-stone-400" /> Original listing
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-indigo-500" /> Optimized
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label="Scores per run">
        {[0, 50, 100].map((v) => (
          <line key={v} x1={pad} x2={w - pad} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-white/8" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={line('originalScore')} fill="none" className="stroke-stone-400" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={line('optimizedScore')} fill="none" className="stroke-indigo-500" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </section>
  );
}
