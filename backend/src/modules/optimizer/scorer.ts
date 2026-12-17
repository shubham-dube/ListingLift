import type { Issue, ScoreDetail } from '@listinglift/shared';
import { LISTING_LIMITS } from '@listinglift/shared';
import type { ListingCopy } from './validator/validate';

export const SCORER_VERSION = 1;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Piecewise score: full points inside [lo, hi], linear fall-off outside. */
function band(value: number, zero: number, lo: number, hi: number, over: number): number {
  if (value <= zero || value >= over) return 0;
  if (value < lo) return (value - zero) / (lo - zero);
  if (value > hi) return (over - value) / (over - hi);
  return 1;
}

/**
 * Deterministic 0–100 listing quality score (explainable, versioned).
 * Title 25 · Bullets 25 · Description 20 · Readability 10 · Compliance 20.
 */
export function scoreListing(copy: ListingCopy, issues: Issue[]): ScoreDetail {
  const l = LISTING_LIMITS;
  const title = copy.title.trim();
  const bullets = copy.bullets.map((b) => b.trim()).filter(Boolean);
  const description = copy.description?.trim() ?? '';

  const titleScore = 25 * band(title.length, 15, 80, l.titleMaxChars, 260);

  const countPart = Math.min(bullets.length, l.bulletCount) / l.bulletCount;
  const avgLen = bullets.length ? bullets.reduce((s, b) => s + b.length, 0) / bullets.length : 0;
  const lengthPart = band(avgLen, 10, 90, l.bulletMaxChars, 400);
  const labelled = bullets.length ? bullets.filter((b) => /^[^:]{3,40}:\s/.test(b)).length / bullets.length : 0;
  const bulletsScore = 12 * countPart + 9 * lengthPart + 4 * labelled;

  const paragraphs = description ? description.split(/\n\s*\n/).filter(Boolean).length : 0;
  const descriptionScore = 16 * band(description.length, 0, 600, l.descriptionMaxChars, 2600) + 4 * Math.min(1, paragraphs / 2);

  const allText = [title, ...bullets, description].join(' ');
  const sentences = allText.split(/[.!?]+\s/).filter((s) => s.trim().length > 0);
  const words = allText.split(/\s+/).filter(Boolean);
  const avgSentence = sentences.length ? words.length / sentences.length : 0;
  const capsRatio = words.length ? words.filter((w) => w.length > 3 && /^[A-Z]+$/.test(w)).length / words.length : 0;
  const readabilityScore = words.length ? 10 * band(avgSentence, 0, 8, 25, 60) * (1 - clamp(capsRatio * 3, 0, 0.6)) : 0;

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.length - errors;
  const complianceScore = clamp(20 - errors * 5 - warnings * 1.5, 0, 20);

  const parts = [
    { key: 'title', label: 'Title', score: titleScore, max: 25 },
    { key: 'bullets', label: 'Bullet points', score: bulletsScore, max: 25 },
    { key: 'description', label: 'Description', score: descriptionScore, max: 20 },
    { key: 'readability', label: 'Readability', score: readabilityScore, max: 10 },
    { key: 'compliance', label: 'Compliance', score: complianceScore, max: 20 },
  ].map((p) => ({ ...p, score: Math.round(p.score * 10) / 10 }));

  return { total: Math.round(clamp(parts.reduce((s, p) => s + p.score, 0), 0, 100)), parts };
}
