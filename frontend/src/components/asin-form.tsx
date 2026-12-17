'use client';

import {
  DEFAULT_MARKETPLACE,
  MARKETPLACES,
  MARKETPLACE_CODES,
  parseAsinInput,
  type MarketplaceCode,
} from '@listinglift/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Loader2, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

const EXAMPLES = [
  { asin: 'B0D1XD1ZV3', label: 'AirPods Pro 2' },
  { asin: 'B0BSHF7WHW', label: 'MacBook Pro' },
  { asin: 'B0CHWRXH8B', label: 'Kindle' },
];

export function AsinForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [marketplace, setMarketplace] = useState<MarketplaceCode>(DEFAULT_MARKETPLACE);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [touched, setTouched] = useState(false);

  const parsed = useMemo(() => parseAsinInput(value), [value]);
  // A pasted URL decides the marketplace.
  useEffect(() => {
    if (parsed?.marketplace) setMarketplace(parsed.marketplace);
  }, [parsed?.marketplace]);

  // "/" focuses the input from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const create = useMutation({
    mutationFn: (input: string) =>
      api.createRun({ input, marketplace, forceRefresh }, crypto.randomUUID()),
    onSuccess: (run) => router.push(`/runs/${run.id}`),
  });

  const submit = (input = value) => {
    setTouched(true);
    if (!parseAsinInput(input) || create.isPending) return;
    create.mutate(input.trim());
  };

  const showInvalid = touched && value.trim() !== '' && !parsed;
  const apiError = create.error instanceof ApiError ? create.error : null;

  return (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div
        className={cn(
          'card flex items-center gap-2 p-1.5 pl-4 transition-shadow focus-within:shadow-[0_0_0_4px] focus-within:shadow-indigo-500/15',
          showInvalid && 'border-rose-300 dark:border-rose-500/40',
        )}
      >
        <Search className="size-4 shrink-0 text-stone-400" aria-hidden />
        <label htmlFor="asin-input" className="sr-only">
          ASIN or Amazon product URL
        </label>
        <input
          id="asin-input"
          ref={inputRef}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="B0D1XD1ZV3 or https://www.amazon.com/dp/…"
          className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[15px] placeholder:font-sans placeholder:text-stone-400 focus:outline-none"
          aria-invalid={showInvalid}
          aria-describedby="asin-help"
        />
        <label htmlFor="marketplace" className="sr-only">
          Marketplace
        </label>
        <select
          id="marketplace"
          value={marketplace}
          onChange={(e) => setMarketplace(e.target.value as MarketplaceCode)}
          className="h-9 rounded-lg border border-stone-200 bg-stone-50 px-2 text-sm dark:border-white/10 dark:bg-white/5"
          title={MARKETPLACES[marketplace].label}
        >
          {MARKETPLACE_CODES.map((code) => (
            <option key={code} value={code}>
              {code} · {MARKETPLACES[code].domain.replace('www.', '')}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={create.isPending}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:opacity-70 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          {create.isPending ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
          <span className="hidden sm:inline">Optimize</span>
        </button>
      </div>

      <div id="asin-help" className="mt-2.5 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-2 px-1 text-sm">
        {showInvalid ? (
          <span className="text-rose-600 dark:text-rose-400">
            That doesn’t look like an ASIN. Use 10 letters/digits or an Amazon product link.
          </span>
        ) : parsed ? (
          <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            ASIN <span className="font-mono">{parsed.asin}</span> on {MARKETPLACES[marketplace].domain.replace('www.', '')}
          </span>
        ) : (
          <span className="muted">
            Press <kbd className="rounded border border-stone-300 px-1 font-mono text-xs dark:border-white/15">/</kbd> to focus · paste
            an ASIN or a product link
          </span>
        )}
        <label className="muted ml-auto flex cursor-pointer items-center gap-1.5 select-none">
          <input
            type="checkbox"
            checked={forceRefresh}
            onChange={(e) => setForceRefresh(e.target.checked)}
            className="size-3.5 accent-indigo-600"
          />
          Re-fetch live listing
        </label>
      </div>

      {apiError && (
        <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <strong className="font-medium">{apiError.message}.</strong> {apiError.hint}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2 px-1 text-sm">
        <span className="muted">Try:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex.asin}
            type="button"
            onClick={() => {
              setValue(ex.asin);
              setMarketplace('US');
            }}
            className="rounded-full border border-stone-200 bg-white px-3 py-1 text-stone-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-white/10 dark:bg-white/5 dark:text-stone-300 dark:hover:border-indigo-400/50 dark:hover:text-indigo-300"
          >
            <span className="font-mono text-xs">{ex.asin}</span> <span className="muted">· {ex.label}</span>
          </button>
        ))}
      </div>
    </form>
  );
}
