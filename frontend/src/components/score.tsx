'use client';

import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ScoreBreakdown } from '@listinglift/shared';
import { cn } from '@/lib/cn';
import { scoreTone, type Tone } from '@/lib/format';

const STROKE: Record<Tone, string> = {
  good: 'stroke-emerald-500',
  ok: 'stroke-amber-500',
  bad: 'stroke-rose-500',
};

function useCountUp(target: number, ms = 700) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

export function ScoreRing({ score, size = 88, label }: { score: number; size?: number; label: string }) {
  const shown = useCountUp(score);
  const r = 40;
  const c = 2 * Math.PI * r;
  return (
    <figure className="flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={`${label} score ${score} of 100`}>
          <circle cx="50" cy="50" r={r} strokeWidth="9" fill="none" className="stroke-stone-200 dark:stroke-white/10" />
          <circle
            cx="50"
            cy="50"
            r={r}
            strokeWidth="9"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c - (c * shown) / 100}
            className={STROKE[scoreTone(score)]}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center font-mono text-2xl font-semibold tabular-nums">{shown}</span>
      </div>
      <figcaption className="label">{label}</figcaption>
    </figure>
  );
}

export function ScorePill({ from, to }: { from: number | null; to: number | null }) {
  if (from == null || to == null) return <span className="muted text-xs">—</span>;
  const delta = to - from;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums">
      <span className="muted">{from}</span>
      <ArrowRight className="size-3 text-stone-400" aria-hidden />
      <span
        className={cn(
          'font-semibold',
          scoreTone(to) === 'good' ? 'text-emerald-600 dark:text-emerald-400' : scoreTone(to) === 'ok' ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400',
        )}
      >
        {to}
      </span>
      {delta !== 0 && (
        <span className={cn('ml-0.5', delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600')}>
          {delta > 0 ? '+' : ''}
          {delta}
        </span>
      )}
    </span>
  );
}

export function ScoreHero({
  original,
  optimized,
  breakdown,
  summary,
}: {
  original: number;
  optimized: number;
  breakdown: ScoreBreakdown | null;
  summary: string | null;
}) {
  const delta = optimized - original;
  const Trend = delta >= 0 ? TrendingUp : TrendingDown;
  return (
    <section className="card grid gap-6 p-5 md:grid-cols-[auto_1fr] md:p-6" aria-label="Listing score">
      <div className="flex items-center gap-4">
        <ScoreRing score={original} label="Original" />
        <div className="flex flex-col items-center gap-1">
          <ArrowRight className="size-5 text-stone-400" aria-hidden />
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-sm font-semibold',
              delta >= 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-rose-50 text-rose-700',
            )}
          >
            <Trend className="size-3.5" />
            {delta >= 0 ? '+' : ''}
            {delta}
          </span>
        </div>
        <ScoreRing score={optimized} label="Optimized" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {breakdown && (
          <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {breakdown.optimized.parts.map((part) => {
              const before = breakdown.original.parts.find((p) => p.key === part.key);
              return (
                <div key={part.key} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <dt className="text-stone-600 dark:text-stone-300">{part.label}</dt>
                    <dd className="font-mono tabular-nums">
                      <span className="muted">{before?.score ?? 0}</span>
                      <span className="muted"> → </span>
                      <span className="font-semibold">{part.score}</span>
                      <span className="muted">/{part.max}</span>
                    </dd>
                  </div>
                  <div className="relative h-1.5 overflow-hidden rounded-full bg-stone-100 dark:bg-white/8">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-indigo-500/80" style={{ width: `${(part.score / part.max) * 100}%` }} />
                    <div className="absolute inset-y-0 left-0 rounded-full bg-stone-400/60 dark:bg-white/30" style={{ width: `${((before?.score ?? 0) / part.max) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </dl>
        )}
        {summary && (
          <p className="border-l-2 border-indigo-400 pl-3 text-sm leading-relaxed text-stone-700 dark:text-stone-300">{summary}</p>
        )}
      </div>
    </section>
  );
}
