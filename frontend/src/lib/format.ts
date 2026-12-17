import { MARKETPLACES, type MarketplaceCode } from '@listinglift/shared';

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function formatUsd(value: number | null | undefined): string {
  if (value == null) return '—';
  if (value === 0) return '$0';
  return value < 0.01 ? `$${value.toFixed(4)}` : `$${value.toFixed(3)}`;
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function marketplaceDomain(code: string): string {
  return MARKETPLACES[code as MarketplaceCode]?.domain.replace(/^www\./, '') ?? code;
}

export function amazonUrl(marketplace: string, asin: string): string {
  const domain = MARKETPLACES[marketplace as MarketplaceCode]?.domain ?? 'www.amazon.com';
  return `https://${domain}/dp/${asin}`;
}

export type Tone = 'good' | 'ok' | 'bad';

export function scoreTone(score: number): Tone {
  if (score >= 80) return 'good';
  if (score >= 60) return 'ok';
  return 'bad';
}
