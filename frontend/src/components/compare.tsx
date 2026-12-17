'use client';

import type { Issue } from '@listinglift/shared';
import { AlertCircle, AlertTriangle, Lightbulb } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { wordDiff } from '@/lib/diff';
import { CopyButton } from './ui/primitives';

/** Character budget bar: amber above 90 %, red over the limit, marks an optional "mobile" cut. */
export function CharBudget({ length, max, mark }: { length: number; max: number; mark?: { at: number; label: string } }) {
  const ratio = length / max;
  const tone = ratio > 1 ? 'bg-rose-500' : ratio > 0.9 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="flex items-center gap-2" title={`${length} of ${max} characters`}>
      <div className="relative h-1 w-24 overflow-visible rounded-full bg-stone-200 dark:bg-white/10">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
        {mark && (
          <span
            className="absolute -top-1 h-3 w-px bg-stone-400 dark:bg-white/40"
            style={{ left: `${(mark.at / max) * 100}%` }}
            title={mark.label}
          />
        )}
      </div>
      <span className={cn('font-mono text-[11px] tabular-nums', ratio > 1 ? 'text-rose-600' : 'muted')}>
        {length}/{max}
      </span>
    </div>
  );
}

/** Renders one side of a word diff; the original shows removals, the optimized side shows additions. */
export function DiffText({ before, after, side }: { before: string; after: string; side: 'original' | 'optimized' }) {
  const parts = wordDiff(before, after);
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === 'same') return <span key={i}>{p.value}</span>;
        if (side === 'original' && p.kind === 'removed')
          return (
            <del key={i} className="diff-removed">
              {p.value}
            </del>
          );
        if (side === 'optimized' && p.kind === 'added')
          return (
            <ins key={i} className="diff-added no-underline">
              {p.value}
            </ins>
          );
        return null;
      })}
    </>
  );
}

function Text({ before, after, side, diff }: { before: string; after: string; side: 'original' | 'optimized'; diff: boolean }) {
  if (!diff) return <>{side === 'original' ? before : after}</>;
  return <DiffText before={before} after={after} side={side} />;
}

export function IssueBadges({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1">
      {issues.map((issue, i) => (
        <li
          key={i}
          className={cn(
            'flex items-start gap-1.5 text-xs',
            issue.severity === 'error' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300',
          )}
        >
          {issue.severity === 'error' ? <AlertCircle className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

/** One comparison row: label, original on the left, optimized on the right, aligned. */
export function CompareRow({
  label,
  original,
  optimized,
  diff,
  max,
  mark,
  rationale,
  issues = [],
  emptyOriginal = 'Not present on the live page',
  prose = false,
  index,
}: {
  label: ReactNode;
  original: string | null;
  optimized: string;
  diff: boolean;
  max?: number;
  mark?: { at: number; label: string };
  rationale?: string;
  issues?: Issue[];
  emptyOriginal?: string;
  prose?: boolean;
  index?: number;
}) {
  const textClass = cn('text-[15px] leading-relaxed break-words', prose && 'whitespace-pre-line');
  return (
    <div className="grid gap-px overflow-hidden rounded-lg bg-stone-200 md:grid-cols-2 dark:bg-white/8">
      <div className="bg-white p-4 dark:bg-[#16161a]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="label flex items-center gap-1.5">
            {index != null && <span className="font-mono">{index + 1}</span>}
            <span className="md:hidden">Original ·</span> {label}
          </span>
          {original && max && <CharBudget length={original.length} max={max} mark={mark} />}
        </div>
        {original ? (
          <p className={cn(textClass, 'text-stone-600 dark:text-stone-400')}>
            <Text before={original} after={optimized} side="original" diff={diff} />
          </p>
        ) : (
          <p className="muted text-sm italic">{emptyOriginal}</p>
        )}
      </div>
      <div className="bg-white p-4 dark:bg-[#16161a]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="label flex items-center gap-1.5">
            {index != null && <span className="font-mono">{index + 1}</span>}
            <span className="md:hidden">Optimized ·</span> {label}
          </span>
          <div className="flex items-center gap-1">
            {max && <CharBudget length={optimized.length} max={max} mark={mark} />}
            <CopyButton text={optimized} className="-my-1" />
          </div>
        </div>
        <p className={textClass}>
          <Text before={original ?? ''} after={optimized} side="optimized" diff={diff && !!original} />
        </p>
        <IssueBadges issues={issues} />
        {rationale && (
          <p className="mt-3 flex items-start gap-1.5 rounded-md bg-indigo-50/70 px-2.5 py-2 text-xs leading-relaxed text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-200">
            <Lightbulb className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="font-semibold">Why: </span>
              {rationale}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
