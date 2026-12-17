'use client';

import { ERROR_HINTS, LISTING_LIMITS, TERMINAL_STATUSES, type Issue, type RunDto } from '@listinglift/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertOctagon,
  ArrowUpRight,
  ClipboardCopy,
  Download,
  Eye,
  EyeOff,
  History,
  Info,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { amazonUrl, formatDuration, formatUsd, marketplaceDomain, timeAgo } from '@/lib/format';
import { CompareRow, IssueBadges } from './compare';
import { RunStepper } from './run-stepper';
import { ScoreHero } from './score';
import { Badge, Button, CopyButton, Skeleton } from './ui/primitives';

const WARNING_TEXT: Record<string, string> = {
  DESCRIPTION_MISSING: 'No product description on the page (often replaced by A+ content). The AI wrote one from the title and bullets.',
  BULLETS_MISSING: 'No bullet points found on the page.',
  BRAND_MISSING: 'Brand could not be read from the page.',
};

export function RunView({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['run', id],
    queryFn: () => api.getRun(id),
    // Poll every second until the run reaches a terminal state.
    refetchInterval: (q) => (q.state.data && TERMINAL_STATUSES.includes(q.state.data.status) ? false : 1000),
  });

  if (query.isPending) return <RunSkeleton />;
  if (query.isError) {
    const err = query.error instanceof ApiError ? query.error : null;
    return (
      <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
        <p className="font-medium">{err?.status === 404 ? 'Run not found' : 'Could not load this run'}</p>
        <p className="muted mt-1 text-sm">{err?.hint ?? 'Try again.'}</p>
        <Link href="/" className="mt-4 inline-block text-sm text-indigo-600 hover:underline dark:text-indigo-400">
          Start a new optimization
        </Link>
      </div>
    );
  }

  return <RunContent run={query.data} />;
}

function RunContent({ run }: { run: RunDto }) {
  const [diff, setDiff] = useState(true);
  const snap = run.snapshot;
  const result = run.result;
  const running = !TERMINAL_STATUSES.includes(run.status);

  return (
    <div className="flex flex-col gap-5">
      <RunHeader run={run} />

      {run.status !== 'completed' && (
        <RunStepper
          status={run.status}
          failedAt={snap ? 'optimizing' : 'fetching'}
          startedAt={run.startedAt ?? run.createdAt}
          finishedAt={run.finishedAt}
        />
      )}

      {run.status === 'failed' && run.error && <FailureCard run={run} />}

      {result ? (
        <>
          <ScoreHero
            original={result.originalScore}
            optimized={result.optimizedScore}
            breakdown={result.scoreBreakdown}
            summary={result.changeSummary}
          />

          {snap && snap.extractionWarnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-100/60 px-3 py-2 text-sm text-stone-600 dark:border-white/8 dark:bg-white/4 dark:text-stone-300">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>{snap.extractionWarnings.map((w) => WARNING_TEXT[w] ?? w).join(' ')}</span>
            </div>
          )}

          <section className="flex flex-col gap-3" aria-label="Side-by-side comparison">
            <div className="sticky top-14 z-20 -mx-1 flex items-center gap-3 bg-stone-50/90 px-1 py-2 backdrop-blur dark:bg-[#0c0c0e]/90">
              <div className="hidden flex-1 grid-cols-2 gap-4 md:grid">
                <span className="text-sm font-semibold">Original <span className="muted font-normal">· live on Amazon</span></span>
                <span className="text-sm font-semibold">
                  Optimized <span className="muted font-normal">· {run.llmModel}</span>
                </span>
              </div>
              <Button size="sm" variant={diff ? 'primary' : 'secondary'} onClick={() => setDiff((d) => !d)} aria-pressed={diff} className="ml-auto">
                {diff ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                Highlight changes
              </Button>
            </div>

            <CompareRow
              label="Title"
              original={snap?.title ?? null}
              optimized={result.title}
              diff={diff}
              max={LISTING_LIMITS.titleMaxChars}
              mark={{ at: LISTING_LIMITS.titleMobileChars, label: `Mobile shows ~${LISTING_LIMITS.titleMobileChars} chars` }}
              rationale={result.rationale.title}
              issues={issuesFor(result.issues, 'title')}
            />

            <h3 className="label mt-3 px-1">Bullet points</h3>
            {result.bullets.map((bullet, i) => (
              <CompareRow
                key={i}
                index={i}
                label="Bullet"
                original={snap?.bullets[i] ?? null}
                optimized={bullet}
                diff={diff}
                max={LISTING_LIMITS.bulletMaxChars}
                issues={issuesFor(result.issues, 'bullets', i)}
                emptyOriginal="No bullet in this position"
                rationale={i === 0 ? result.rationale.bullets : undefined}
              />
            ))}
            {snap && snap.bullets.length > result.bullets.length && (
              <p className="muted px-1 text-xs">
                The original had {snap.bullets.length} bullets; Amazon shows 5, so the AI consolidated them.
              </p>
            )}

            <h3 className="label mt-3 px-1">Description</h3>
            <CompareRow
              label="Description"
              original={snap?.description ?? null}
              optimized={result.description}
              diff={diff}
              max={LISTING_LIMITS.descriptionMaxChars}
              rationale={result.rationale.description}
              issues={issuesFor(result.issues, 'description')}
              emptyOriginal="No description on the live page (A+ content or missing)"
              prose
            />

            <h3 className="label mt-3 px-1">Suggested keywords</h3>
            <div className="card p-4">
              <ul className="flex flex-wrap gap-2">
                {result.keywords.map((k) => (
                  <li key={k.term} className="group relative">
                    <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-sm text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                      {k.term}
                    </span>
                  </li>
                ))}
              </ul>
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                {result.keywords.map((k) => (
                  <div key={k.term}>
                    <dt className="font-medium">{k.term}</dt>
                    <dd className="muted text-xs leading-relaxed">{k.rationale}</dd>
                  </div>
                ))}
              </dl>
              <IssueBadges issues={issuesFor(result.issues, 'keywords')} />
              <div className="mt-3 flex justify-end">
                <CopyButton text={result.keywords.map((k) => k.term).join(', ')} label="Copy keywords" />
              </div>
            </div>
          </section>

          <ComplianceSummary issues={result.issues} />
        </>
      ) : (
        running && <ComparisonSkeleton snapshotTitle={snap?.title} />
      )}

      <RunDetails run={run} />
    </div>
  );
}

function issuesFor(issues: Issue[], field: Issue['field'], index?: number) {
  return issues.filter((i) => i.field === field && (index === undefined || i.index === index));
}

function RunHeader({ run }: { run: RunDto }) {
  const snap = run.snapshot;
  const result = run.result;
  const exportAll = () => {
    if (!result) return '';
    return [
      `TITLE\n${result.title}`,
      `BULLET POINTS\n${result.bullets.map((b) => `• ${b}`).join('\n')}`,
      `DESCRIPTION\n${result.description}`,
      `KEYWORDS\n${result.keywords.map((k) => k.term).join(', ')}`,
    ].join('\n\n');
  };
  const downloadJson = () => {
    const blob = new Blob([JSON.stringify({ asin: run.product.asin, marketplace: run.product.marketplace, original: snap, optimized: result }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `listinglift-${run.product.asin}-${run.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 dark:border-white/8">
        {snap?.imageUrl ? (
          // Product images are tiny and come from Amazon's CDN; next/image adds nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={snap.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <Skeleton className="size-full" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 text-lg leading-snug font-semibold tracking-tight sm:text-xl">
          {snap?.title ?? run.product.title ?? `ASIN ${run.product.asin}`}
        </h1>
        <div className="muted mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-mono text-stone-700 dark:text-stone-300">{run.product.asin}</span>
          <span>{marketplaceDomain(run.product.marketplace)}</span>
          {snap?.brand && <span>{snap.brand}</span>}
          {snap && <span>fetched {timeAgo(snap.lastSeenAt)}</span>}
          <a
            href={amazonUrl(run.product.marketplace, run.product.asin)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 hover:text-indigo-600 dark:hover:text-indigo-400"
          >
            View on Amazon <ArrowUpRight className="size-3" />
          </a>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {result && (
          <>
            <CopyAllButton getText={exportAll} />
            <Button size="sm" onClick={downloadJson}>
              <Download className="size-3.5" /> JSON
            </Button>
          </>
        )}
        <Link
          href={`/history/${run.product.id}`}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium hover:bg-stone-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
        >
          <History className="size-3.5" /> History
        </Link>
        {TERMINAL_STATUSES.includes(run.status) && <RerunButton run={run} />}
      </div>
    </header>
  );
}

function CopyAllButton({ getText }: { getText: () => string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="primary"
      onClick={async () => {
        await navigator.clipboard.writeText(getText());
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      <ClipboardCopy className="size-3.5" /> {copied ? 'Copied!' : 'Copy all'}
    </Button>
  );
}

function RerunButton({ run }: { run: RunDto }) {
  const router = useRouter();
  const create = useMutation({
    mutationFn: () =>
      api.createRun({ input: run.product.asin, marketplace: run.product.marketplace, forceRefresh: false }, crypto.randomUUID()),
    onSuccess: (next) => router.push(`/runs/${next.id}`),
  });
  return (
    <Button size="sm" onClick={() => create.mutate()} disabled={create.isPending} title="Run a new optimization for this ASIN">
      <RotateCcw className={cn('size-3.5', create.isPending && 'animate-spin')} /> Re-run
    </Button>
  );
}

function FailureCard({ run }: { run: RunDto }) {
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: () => api.retryRun(run.id),
    onSuccess: (next) => client.setQueryData(['run', run.id], next),
  });
  const code = run.error!.code;
  return (
    <div role="alert" className="card flex flex-col gap-3 border-rose-200 p-5 sm:flex-row sm:items-start dark:border-rose-500/30">
      <AlertOctagon className="size-5 shrink-0 text-rose-600 dark:text-rose-400" />
      <div className="flex-1">
        <p className="font-medium">{run.error!.message}</p>
        <p className="muted mt-0.5 text-sm">{ERROR_HINTS[code]}</p>
        <p className="mt-2 font-mono text-[11px] text-stone-400">{code}</p>
        {retry.error instanceof ApiError && <p className="mt-2 text-sm text-rose-600">{retry.error.message}</p>}
      </div>
      <Button variant="primary" onClick={() => retry.mutate()} disabled={retry.isPending}>
        <RotateCcw className={cn('size-4', retry.isPending && 'animate-spin')} /> Try again
      </Button>
    </div>
  );
}

function ComplianceSummary({ issues }: { issues: Issue[] }) {
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
      <ShieldCheck className={cn('size-5', errors ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400')} />
      <span className="font-medium">Amazon style &amp; compliance checks</span>
      <Badge tone={errors ? 'bad' : 'good'}>{errors} errors</Badge>
      <Badge tone={warnings ? 'ok' : 'good'}>{warnings} warnings</Badge>
      <span className="muted text-xs">
        Length limits, prohibited claims (e.g. “best seller”, “100% guaranteed”), promotional language, ALL-CAPS, special characters, and facts not in the original.
      </span>
    </div>
  );
}

function RunDetails({ run }: { run: RunDto }) {
  const calls = run.providerCalls ?? [];
  const started = run.startedAt ? new Date(run.startedAt).getTime() : null;
  const finished = run.finishedAt ? new Date(run.finishedAt).getTime() : null;
  return (
    <details className="card group p-4 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 select-none">
        <span className="font-medium">Run details</span>
        <span className="muted flex flex-wrap gap-x-3 text-xs">
          <span>{run.llmProvider}/{run.llmModel}</span>
          <span>{run.promptVersion}</span>
          {started && finished && <span>{formatDuration(finished - started)}</span>}
          <span>cost {formatUsd(run.totalCostUsd)}</span>
        </span>
        <span className="muted ml-auto text-xs group-open:hidden">Show</span>
        <span className="muted ml-auto hidden text-xs group-open:inline">Hide</span>
      </summary>
      {calls.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="muted">
              <tr className="border-b border-stone-200 dark:border-white/8">
                <th className="py-1.5 pr-3 font-medium">Step</th>
                <th className="py-1.5 pr-3 font-medium">Provider</th>
                <th className="py-1.5 pr-3 font-medium">Result</th>
                <th className="py-1.5 pr-3 text-right font-medium">Tokens in/out</th>
                <th className="py-1.5 pr-3 text-right font-medium">Time</th>
                <th className="py-1.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {calls.map((c) => (
                <tr key={c.id} className="border-b border-stone-100 last:border-0 dark:border-white/5">
                  <td className="py-1.5 pr-3">
                    {c.operation} <span className="muted">#{c.attempt}</span>
                  </td>
                  <td className="py-1.5 pr-3">{c.provider}{c.model ? `/${c.model}` : ''}</td>
                  <td className="py-1.5 pr-3">
                    <Badge tone={c.status === 'succeeded' ? 'good' : 'bad'}>
                      {c.status === 'succeeded' ? 'ok' : (c.errorCode ?? 'failed')}
                      {c.httpStatus ? ` · ${c.httpStatus}` : ''}
                    </Badge>
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">
                    {c.inputTokens != null ? `${c.inputTokens.toLocaleString()} / ${(c.outputTokens ?? 0).toLocaleString()}` : '—'}
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{formatDuration(c.durationMs)}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatUsd(c.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted mt-3 text-xs">No external calls recorded yet.</p>
      )}
    </details>
  );
}

function ComparisonSkeleton({ snapshotTitle }: { snapshotTitle?: string }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      <Skeleton className="h-36 w-full rounded-xl" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid gap-px overflow-hidden rounded-lg md:grid-cols-2">
          <div className="card space-y-2 p-4">
            {i === 0 && snapshotTitle ? <p className="text-[15px] text-stone-600 dark:text-stone-400">{snapshotTitle}</p> : <><Skeleton className="h-3 w-1/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></>}
          </div>
          <div className="card space-y-2 p-4">
            <Skeleton className="h-3 w-1/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function RunSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy>
      <div className="flex gap-4">
        <Skeleton className="size-20 rounded-xl" />
        <div className="flex-1 space-y-2 pt-1">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-16 w-full rounded-xl" />
      <ComparisonSkeleton />
    </div>
  );
}
