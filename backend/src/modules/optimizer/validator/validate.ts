import type { Issue } from '@listinglift/shared';
import { RULES, STOP_WORDS } from './rules';

export interface ListingCopy {
  title: string;
  bullets: string[];
  description: string | null;
}

const EMOJI = /\p{Extended_Pictographic}/u;
const URL_OR_EMAIL = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}|\b[\w.+-]+@[\w-]+\.[\w.]+\b/i;
const HTML_TAG = /<\/?[a-z][^>]*>/i;
const prohibited = RULES.prohibitedPhrases.map((p) => ({ re: new RegExp(`(?:^|[^\\w])(?:${p.pattern})(?![\\w])`, 'i'), label: p.label }));
const subjective = new RegExp(`\\b(?:${RULES.subjectiveWords.join('|')})\\b`, 'i');

function textIssues(field: Issue['field'], text: string, index?: number): Issue[] {
  const issues: Issue[] = [];
  const at = index === undefined ? {} : { index };
  for (const rule of prohibited) {
    const match = text.match(rule.re);
    if (match) {
      issues.push({ field, rule: 'prohibited_claim', severity: 'error', message: `Contains ${rule.label}: "${match[0].trim()}"`, ...at });
    }
  }
  if (EMOJI.test(text)) issues.push({ field, rule: 'emoji', severity: 'error', message: 'Emojis are not allowed', ...at });
  if (URL_OR_EMAIL.test(text)) issues.push({ field, rule: 'url_or_contact', severity: 'error', message: 'URLs, emails or contact details are not allowed', ...at });
  if (HTML_TAG.test(text)) issues.push({ field, rule: 'html', severity: 'error', message: 'HTML tags are not allowed', ...at });
  const subj = text.match(subjective);
  if (subj) issues.push({ field, rule: 'subjective_claim', severity: 'warning', message: `Subjective wording: "${subj[0]}"`, ...at });
  return issues;
}

export function titleWordRepeats(title: string): string[] {
  const counts = new Map<string, number>();
  for (const raw of title.toLowerCase().split(/[\s,/()]+/)) {
    const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!word || STOP_WORDS.has(word) || /^\d+$/.test(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n > RULES.titleMaxWordRepeats).map(([w]) => w);
}

/** Checks listing copy (original or optimized) against Amazon style rules. */
export function validateCopy(copy: ListingCopy, brand: string | null = null): Issue[] {
  const issues: Issue[] = [];
  const l = RULES.limits;

  // Title
  const title = copy.title.trim();
  if (title.length > l.titleMaxChars) {
    issues.push({ field: 'title', rule: 'title_length', severity: 'error', message: `Title is ${title.length} characters (max ${l.titleMaxChars})` });
  } else if (title.length < 40) {
    issues.push({ field: 'title', rule: 'title_too_short', severity: 'warning', message: `Title is only ${title.length} characters; key attributes may be missing` });
  }
  const brandChars = new Set(brand ?? '');
  const banned = RULES.titleBannedChars.filter((c) => title.includes(c) && !brandChars.has(c));
  if (banned.length) {
    issues.push({ field: 'title', rule: 'title_banned_chars', severity: 'error', message: `Title contains banned characters: ${banned.join(' ')}` });
  }
  const repeats = titleWordRepeats(title);
  if (repeats.length) {
    issues.push({ field: 'title', rule: 'title_word_repeats', severity: 'error', message: `Words repeated more than ${RULES.titleMaxWordRepeats} times: ${repeats.join(', ')}` });
  }
  const shouting = title.split(/\s+/).filter((w) => w.length > 4 && /^[A-Z]+$/.test(w));
  if (shouting.length > 1) {
    issues.push({ field: 'title', rule: 'title_all_caps', severity: 'warning', message: `ALL CAPS words in title: ${shouting.join(', ')}` });
  }
  issues.push(...textIssues('title', title));

  // Bullets
  if (copy.bullets.length !== l.bulletCount) {
    issues.push({ field: 'bullets', rule: 'bullet_count', severity: copy.bullets.length === 0 ? 'error' : 'warning', message: `${copy.bullets.length} bullets (recommended ${l.bulletCount})` });
  }
  copy.bullets.forEach((bullet, index) => {
    const length = bullet.trim().length;
    if (length > l.bulletMaxChars) {
      issues.push({ field: 'bullets', rule: 'bullet_length', severity: 'error', index, message: `Bullet ${index + 1} is ${length} characters (max ${l.bulletMaxChars})` });
    } else if (length < l.bulletMinChars) {
      issues.push({ field: 'bullets', rule: 'bullet_too_short', severity: 'warning', index, message: `Bullet ${index + 1} is only ${length} characters` });
    }
    issues.push(...textIssues('bullets', bullet, index));
  });

  // Description
  const description = copy.description?.trim() ?? '';
  if (!description) {
    issues.push({ field: 'description', rule: 'description_missing', severity: 'error', message: 'No product description' });
  } else {
    if (description.length > l.descriptionMaxChars) {
      issues.push({ field: 'description', rule: 'description_length', severity: 'error', message: `Description is ${description.length} characters (max ${l.descriptionMaxChars})` });
    } else if (description.length < 200) {
      issues.push({ field: 'description', rule: 'description_too_short', severity: 'warning', message: `Description is only ${description.length} characters` });
    }
    issues.push(...textIssues('description', description));
  }
  return issues;
}

/** Extra checks that apply to generated keywords. */
export function validateKeywords(keywords: { term: string }[], original: ListingCopy): Issue[] {
  const issues: Issue[] = [];
  const l = RULES.limits;
  if (keywords.length < l.keywordsMin || keywords.length > l.keywordsMax) {
    issues.push({ field: 'keywords', rule: 'keyword_count', severity: 'error', message: `${keywords.length} keywords (expected ${l.keywordsMin}-${l.keywordsMax})` });
  }
  const haystack = [original.title, ...original.bullets, original.description ?? ''].join(' ').toLowerCase();
  const seen = new Set<string>();
  keywords.forEach(({ term }, index) => {
    const key = term.trim().toLowerCase();
    if (seen.has(key)) issues.push({ field: 'keywords', rule: 'keyword_duplicate', severity: 'error', index, message: `Duplicate keyword "${term}"` });
    seen.add(key);
    if (key && haystack.includes(key)) {
      issues.push({ field: 'keywords', rule: 'keyword_not_new', severity: 'warning', index, message: `"${term}" already appears in the original listing` });
    }
  });
  return issues;
}

export const countErrors = (issues: Issue[]): number => issues.filter((i) => i.severity === 'error').length;
