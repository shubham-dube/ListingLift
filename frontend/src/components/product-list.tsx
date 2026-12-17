'use client';

import type { ProductSummaryDto } from '@listinglift/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, Loader2, PackageSearch, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { ScorePill } from './score';
import { Badge, Button, EmptyState, Skeleton } from './ui/primitives';

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function ProductRow({ product }: { product: ProductSummaryDto }) {
  const latest = product.latestRun;
  return (
    <li>
      <Link
        href={`/history/${product.id}`}
        className="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-stone-50 dark:hover:bg-white/4"
      >
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-sm font-medium">{product.title ?? <span className="muted italic">Title not fetched yet</span>}</p>
          <p className="muted mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs">
            <span className="font-mono text-stone-700 dark:text-stone-300">{product.asin}</span>
            <Badge>{product.marketplace}</Badge>
            <span>
              {product.runCount} run{product.runCount === 1 ? '' : 's'}
            </span>
            <span>{timeAgo(product.lastRunAt)}</span>
          </p>
        </div>
        <div className="hidden sm:block">
          {latest?.status === 'failed' ? (
            <Badge tone="bad">failed</Badge>
          ) : latest && latest.status !== 'completed' ? (
            <Badge tone="accent">{latest.status}</Badge>
          ) : (
            <ScorePill from={latest?.originalScore ?? null} to={latest?.optimizedScore ?? null} />
          )}
        </div>
        <ChevronRight className="size-4 text-stone-300 transition-transform group-hover:translate-x-0.5 dark:text-stone-600" />
      </Link>
    </li>
  );
}

export function ProductList({ searchable = true, limit = 20, showMore = true }: { searchable?: boolean; limit?: number; showMore?: boolean }) {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 250);
  const products = useInfiniteQuery({
    queryKey: ['products', debounced, limit],
    queryFn: ({ pageParam }) => api.listProducts({ query: debounced || undefined, cursor: pageParam, limit }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = products.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-3">
      {searchable && (
        <div className="card flex items-center gap-2 px-3">
          <Search className="size-4 text-stone-400" aria-hidden />
          <label htmlFor="history-search" className="sr-only">
            Search history
          </label>
          <input
            id="history-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by ASIN or title…"
            className="h-10 flex-1 bg-transparent text-sm focus:outline-none"
          />
          {products.isFetching && <Loader2 className="size-4 animate-spin text-stone-400" />}
        </div>
      )}

      {products.isPending ? (
        <div className="card divide-y divide-stone-100 dark:divide-white/5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 px-4 py-3.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : products.isError ? (
        <EmptyState icon={<PackageSearch className="size-5" />} title="Could not load history">
          {products.error instanceof ApiError ? products.error.hint : 'Try again.'}
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState icon={<PackageSearch className="size-5" />} title={debounced ? 'No matches' : 'No optimizations yet'}>
          {debounced ? `Nothing matches “${debounced}”.` : 'Paste an ASIN on the Optimize page and your runs will appear here.'}
        </EmptyState>
      ) : (
        <ul className="card divide-y divide-stone-100 overflow-hidden dark:divide-white/5">
          {items.map((p) => (
            <ProductRow key={p.id} product={p} />
          ))}
        </ul>
      )}

      {showMore && products.hasNextPage && (
        <Button className="self-center" onClick={() => products.fetchNextPage()} disabled={products.isFetchingNextPage}>
          {products.isFetchingNextPage && <Loader2 className="size-4 animate-spin" />} Load more
        </Button>
      )}
    </div>
  );
}
