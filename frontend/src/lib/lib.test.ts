import { describe, expect, it } from 'vitest';
import { changeRatio, wordDiff } from './diff';
import { formatUsd, scoreTone, timeAgo } from './format';

describe('wordDiff', () => {
  it('marks added and removed words', () => {
    const parts = wordDiff('fast red car', 'fast blue car');
    expect(parts.filter((p) => p.kind === 'removed').map((p) => p.value.trim())).toEqual(['red']);
    expect(parts.filter((p) => p.kind === 'added').map((p) => p.value.trim())).toEqual(['blue']);
  });
  it('computes a change ratio', () => {
    expect(changeRatio('same', 'same')).toBe(0);
    expect(changeRatio('', 'all new')).toBe(1);
  });
});

describe('format', () => {
  it('formats usd', () => {
    expect(formatUsd(null)).toBe('—');
    expect(formatUsd(0.0251)).toBe('$0.025');
    expect(formatUsd(0.0012)).toBe('$0.0012');
  });
  it('formats relative time', () => {
    const now = Date.parse('2026-01-01T12:00:00Z');
    expect(timeAgo('2026-01-01T11:57:00Z', now)).toBe('3 minutes ago');
    expect(timeAgo('2026-01-01T12:00:00Z', now)).toBe('just now');
  });
  it('maps scores to tones', () => {
    expect(scoreTone(85)).toBe('good');
    expect(scoreTone(65)).toBe('ok');
    expect(scoreTone(30)).toBe('bad');
  });
});
