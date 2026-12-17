import type { Issue } from '@listinglift/shared';
import type { ListingCopy } from './validator/validate';

const NUMBER_WITH_UNIT =
  /(\d+(?:[.,]\d+)?)\s*(%|mah|mm|cm|km|m|kg|mg|g|lbs?|oz|ml|l|hours?|hrs?|h|minutes?|mins?|w|v|hz|gb|tb|mb|inch(?:es)?|in|ft|feet|pack|pcs|pieces|count|ct|years?|months?|days?)?\b/gi;

const normalizeNumber = (raw: string): string => String(Number(raw.replace(',', '.')));

function numbersIn(text: string, includeBare: boolean): Set<string> {
  const found = new Set<string>();
  for (const match of text.matchAll(NUMBER_WITH_UNIT)) {
    const [, num, unit] = match;
    if (!num) continue;
    const value = normalizeNumber(num);
    // Bare single digits ("3 sizes", "5 colors") are too ambiguous to flag.
    if (!unit && !includeBare && Number(value) < 10) continue;
    found.add(value);
  }
  return found;
}

/**
 * Flags numbers in the optimized copy that never appear in the source listing —
 * a cheap guard against invented specs (capacity, battery life, dimensions…).
 */
export function factDriftIssues(source: ListingCopy, optimized: ListingCopy): Issue[] {
  const sourceText = [source.title, ...source.bullets, source.description ?? ''].join('\n');
  const known = numbersIn(sourceText, true);
  const issues: Issue[] = [];
  const check = (field: Issue['field'], text: string, index?: number) => {
    for (const value of numbersIn(text, false)) {
      if (!known.has(value)) {
        issues.push({
          field,
          rule: 'unsupported_number',
          severity: 'warning',
          message: `"${value}" does not appear in the original listing — verify this spec`,
          ...(index === undefined ? {} : { index }),
        });
      }
    }
  };
  check('title', optimized.title);
  optimized.bullets.forEach((b, i) => check('bullets', b, i));
  check('description', optimized.description ?? '');
  return issues;
}
