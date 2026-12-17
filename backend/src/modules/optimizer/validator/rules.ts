import { LISTING_LIMITS } from '@listinglift/shared';

/**
 * Amazon copy rules, used by BOTH the prompt (as instructions) and the
 * validator (as checks) so they never drift. Sources:
 * docs/research/01-problem-research.md §2.2.
 */
export const RULES = {
  limits: LISTING_LIMITS,
  /** Characters banned in titles unless part of the brand name (2025 title policy). */
  titleBannedChars: ['!', '$', '?', '_', '{', '}', '^', '¬', '¦', '~', '*', '<', '>', '|', ';'],
  /** Max repetitions of the same word in a title (articles/prepositions excluded). */
  titleMaxWordRepeats: 2,
  /** Promotional, unverifiable or restricted claims (case-insensitive, word-bounded). */
  prohibitedPhrases: [
    { pattern: 'best[- ]?sell(?:er|ing)', label: '"best seller"' },
    { pattern: '#\\s?1|number one|no\\.\\s?1', label: '"#1" claims' },
    { pattern: 'top[- ]rated', label: '"top rated"' },
    { pattern: 'free shipping|free delivery', label: 'shipping offers' },
    { pattern: 'on sale|discount(?:ed)?|cheapest|lowest price|limited[- ]time|deal of the day|buy now|hot (?:item|sale)', label: 'pricing/promotional language' },
    { pattern: 'guarantee(?:d|s)?|money[- ]back|refunds?', label: 'guarantees/refund promises' },
    { pattern: '100\\s?% (?:satisf\\w*|guarantee\\w*)', label: 'satisfaction guarantees' },
    { pattern: 'eco[- ]?friendly|environmentally friendly|biodegradable|compostable|non[- ]?toxic|carbon[- ]neutral', label: 'unverified environmental claims' },
    { pattern: 'anti[- ]?bacterial|anti[- ]?microbial|anti[- ]?viral|kills? (?:\\d+% of )?(?:germs|bacteria|viruses)|sanitiz\\w*|disinfect\\w*', label: 'pesticidal/antimicrobial claims' },
    { pattern: 'fda[- ]approved|clinically (?:proven|tested)|doctor[- ]recommended|cures?|heals?|prevents? (?:disease|illness|cancer)', label: 'medical/health claims' },
  ],
  /** Subjective words allowed but discouraged. */
  subjectiveWords: ['best', 'perfect', 'amazing', 'incredible', 'ultimate', 'unbeatable', 'world-class'],
} as const;

export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'so', 'yet', 'of', 'in', 'on', 'at', 'to', 'by', 'with',
  'from', 'as', 'into', 'per', 'up', 'via', 'vs', '&', '-', '–', '|', 'x', 'w/',
]);

/** Human-readable rules block injected into the system prompt. */
export function rulesAsPromptText(): string {
  const l = RULES.limits;
  return [
    `TITLE: at most ${l.titleMaxChars} characters (aim for 120-${l.titleMaxChars - 20}); put brand + core product + top differentiator in the first ${l.titleMobileChars} characters (mobile truncation). Use Title Case. Do not use these characters: ${RULES.titleBannedChars.join(' ')}. No word may appear more than ${RULES.titleMaxWordRepeats} times (ignoring articles/prepositions). No promotional phrases, no ALL CAPS words except standard acronyms/units.`,
    `BULLETS: exactly ${l.bulletCount} bullets, each ${l.bulletMinChars}-${l.bulletMaxChars} characters. Start each with a short capitalized benefit label followed by a colon (e.g. "LONG BATTERY LIFE: ..."), then a concrete, factual explanation. One idea per bullet. No emojis, no special symbols, no URLs, no seller/contact info.`,
    `DESCRIPTION: ${Math.round(l.descriptionMaxChars * 0.5)}-${l.descriptionMaxChars - 100} characters of plain text (no HTML, no markdown), 2-4 short paragraphs separated by blank lines: what it is, who it is for, key benefits, what is included / how to use.`,
    `KEYWORDS: ${l.keywordsMin}-${l.keywordsMax} NEW high-intent search phrases (2-4 words each) a shopper would type, that do NOT already appear in the original copy. Each with a one-sentence rationale.`,
    `PROHIBITED anywhere: ${RULES.prohibitedPhrases.map((p) => p.label).join('; ')}. Avoid subjective superlatives (${RULES.subjectiveWords.join(', ')}).`,
  ].join('\n');
}
