'use client';

import type { RunStatus } from '@listinglift/shared';
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

const STEPS: { key: RunStatus; label: string; hint: string }[] = [
  { key: 'queued', label: 'Queued', hint: 'Waiting for a worker' },
  { key: 'fetching', label: 'Fetching listing', hint: 'Reading the live Amazon page' },
  { key: 'optimizing', label: 'Optimizing', hint: 'AI rewrite, validation and scoring' },
  { key: 'completed', label: 'Done', hint: 'Saved to history' },
];
const ORDER: RunStatus[] = ['queued', 'fetching', 'optimizing', 'completed'];

/** Live progress for a run; mirrors the backend status exactly (no fake progress). */
export function RunStepper({
  status,
  failedAt,
  startedAt,
  finishedAt,
}: {
  status: RunStatus;
  failedAt?: RunStatus;
  startedAt: string;
  finishedAt?: string | null;
}) {
  const current = status === 'failed' ? (failedAt ?? 'fetching') : status;
  const idx = ORDER.indexOf(current);
  const elapsed = useElapsed(startedAt, finishedAt ?? null);
  return (
    <div className="card p-4" aria-live="polite">
      <ol className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-0">
        {STEPS.map((step, i) => {
          const done = i < idx || status === 'completed';
          const active = i === idx && status !== 'completed';
          const failed = active && status === 'failed';
          return (
            <li key={step.key} className="flex flex-1 items-center gap-3">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ring-1 ring-inset',
                  done && 'bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500',
                  active && !failed && 'bg-indigo-50 text-indigo-700 ring-indigo-300 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/40',
                  failed && 'bg-rose-50 text-rose-700 ring-rose-300 dark:bg-rose-500/15 dark:text-rose-300',
                  !done && !active && 'text-stone-400 ring-stone-200 dark:ring-white/10',
                )}
              >
                {done ? <Check className="size-3.5" /> : failed ? <X className="size-3.5" /> : active ? <Loader2 className="size-3.5 animate-spin" /> : i + 1}
              </span>
              <span className="flex flex-col leading-tight">
                <span className={cn('text-sm font-medium', !done && !active && 'muted')}>{step.label}</span>
                {active && <span className="muted text-xs">{failed ? 'Failed here' : step.hint}</span>}
              </span>
              {i < STEPS.length - 1 && (
                <span className={cn('mx-3 hidden h-px flex-1 sm:block', done ? 'bg-indigo-400' : 'bg-stone-200 dark:bg-white/10')} />
              )}
            </li>
          );
        })}
        <li className="muted font-mono text-xs tabular-nums sm:ml-4">{elapsed}s</li>
      </ol>
    </div>
  );
}

function useElapsed(from: string, to: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (to) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [to]);
  const end = to ? new Date(to).getTime() : now;
  return Math.max(0, Math.round((end - new Date(from).getTime()) / 1000));
}
