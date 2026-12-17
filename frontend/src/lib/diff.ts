import { diffWords } from 'diff';

export interface DiffPart {
  value: string;
  kind: 'same' | 'added' | 'removed';
}

/** Word-level diff between original and optimized copy. */
export function wordDiff(before: string, after: string): DiffPart[] {
  return diffWords(before, after).map((c) => ({
    value: c.value,
    kind: c.added ? 'added' : c.removed ? 'removed' : 'same',
  }));
}

/** Share of the optimized text that is new, 0..1: a quick "how much changed" signal. */
export function changeRatio(before: string, after: string): number {
  if (!after) return 0;
  const added = wordDiff(before, after)
    .filter((p) => p.kind === 'added')
    .reduce((n, p) => n + p.value.length, 0);
  return Math.min(1, added / after.length);
}
