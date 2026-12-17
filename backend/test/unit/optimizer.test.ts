import { describe, expect, it } from 'vitest';
import type { LlmProvider, LlmRequest, LlmResponse } from '../../src/modules/optimizer';
import { OptimizerService, computeCostUsd, scoreListing, validateCopy, validateKeywords } from '../../src/modules/optimizer';
import { factDriftIssues } from '../../src/modules/optimizer/fact-check';
import { buildSystemPrompt, buildUserPrompt } from '../../src/modules/optimizer/prompts/v1';
import type { ProviderCallRecord } from '../../src/lib/call-recorder';
import { AppError } from '../../src/lib/errors';
import { systemClock } from '../../src/lib/runtime';

const original = {
  title: 'Acme Wireless Earbuds Bluetooth 5.3 40H Playtime',
  bullets: ['40-HOUR PLAYTIME: Up to 8 hours per charge.', 'IPX7 WATERPROOF: Sweat resistant.'],
  description: 'Acme earbuds with 10 mm drivers.',
  brand: 'Acme',
  categoryPath: ['Electronics'],
};

const goodOutput = {
  title: 'Acme Wireless Earbuds, Bluetooth 5.3 In-Ear Headphones with 40H Playtime and IPX7 Waterproof Rating for Running and Commuting',
  bullets: [
    'ALL-DAY LISTENING: Up to 8 hours per charge and 40 hours in total with the compact charging case.',
    'STABLE BLUETOOTH 5.3: Fast pairing and a steady connection for music, calls and video on the go.',
    'IPX7 WATERPROOF: Sweat and rain resistant design that keeps up with workouts and wet commutes.',
    'RICH BALANCED SOUND: 10 mm drivers deliver clear vocals and deep bass at every volume level.',
    'SECURE COMFORTABLE FIT: Lightweight in-ear design stays in place during runs and long calls.',
  ],
  description:
    'Acme Wireless Earbuds are built for people who move. Bluetooth 5.3 pairs quickly and keeps a steady connection, while 10 mm drivers produce balanced sound with clear vocals.\n\nWith 8 hours per charge and 40 hours in total from the compact case, they last through workouts, commutes and long workdays. The IPX7 rating means sweat and rain are not a problem.',
  keywords: [
    { term: 'running earbuds', rationale: 'Sport use case.' },
    { term: 'wireless earphones for gym', rationale: 'Gym intent.' },
    { term: 'sweatproof headphones', rationale: 'Synonym for waterproof.' },
  ],
  rationale: { title: 'Front-loaded brand.', bullets: 'Benefit-first.', description: 'Narrative.' },
  changeSummary: 'Clearer, benefit-led copy.',
};

class FakeLlm implements LlmProvider {
  readonly id = 'anthropic';
  readonly model = 'claude-opus-5-5';
  requests: LlmRequest<unknown>[] = [];
  constructor(private readonly outputs: unknown[]) {}
  async generateJson<T>(request: LlmRequest<T>): Promise<LlmResponse> {
    this.requests.push(request as LlmRequest<unknown>);
    const data = this.outputs[Math.min(this.requests.length - 1, this.outputs.length - 1)];
    if (data instanceof Error) throw data;
    return { data, model: this.model, stopReason: 'end_turn', usage: { inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 0, cacheWriteTokens: 0 } };
  }
}

describe('validateCopy', () => {
  it('passes compliant copy', () => {
    const issues = validateCopy({ title: goodOutput.title, bullets: goodOutput.bullets, description: goodOutput.description }, 'Acme');
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('flags title length, banned characters, repeats and prohibited claims', () => {
    const issues = validateCopy({
      title: `Best Seller! Earbuds Earbuds Earbuds ${'x'.repeat(200)}`,
      bullets: ['FREE SHIPPING: buy now 😀 at https://example.com', 'Guaranteed eco-friendly antibacterial case'],
      description: '<b>FDA approved</b>',
    });
    const rules = issues.map((i) => i.rule);
    expect(rules).toEqual(
      expect.arrayContaining(['title_length', 'title_banned_chars', 'title_word_repeats', 'prohibited_claim', 'emoji', 'url_or_contact', 'html', 'bullet_count']),
    );
    expect(issues.filter((i) => i.rule === 'prohibited_claim').length).toBeGreaterThanOrEqual(5);
  });

  it('does not flag words that merely contain a banned phrase', () => {
    const issues = validateCopy({ title: 'Saleh Unrefundable Treats for Dogs Healthy Snack Pack', bullets: [], description: 'Discountenance.' });
    expect(issues.filter((i) => i.rule === 'prohibited_claim')).toEqual([]);
  });
});

describe('validateKeywords', () => {
  it('flags duplicates, wrong counts and keywords already in the copy', () => {
    const issues = validateKeywords([{ term: 'wireless earbuds' }, { term: 'Wireless Earbuds' }], original);
    expect(issues.map((i) => i.rule)).toEqual(expect.arrayContaining(['keyword_count', 'keyword_duplicate', 'keyword_not_new']));
  });
});

describe('factDriftIssues', () => {
  it('flags numbers not present in the source', () => {
    const issues = factDriftIssues(original, { title: 'Acme Earbuds 60H Playtime 5000 mAh', bullets: ['40 hours total'], description: 'Comes in 3 colors.' });
    expect(issues.map((i) => i.message)).toEqual([expect.stringContaining('"60"'), expect.stringContaining('"5000"')]);
  });
});

describe('scoreListing', () => {
  it('scores a complete listing higher than a thin one', () => {
    const rich = scoreListing({ title: goodOutput.title, bullets: goodOutput.bullets, description: goodOutput.description }, []);
    const thin = scoreListing(original, validateCopy(original));
    expect(rich.total).toBeGreaterThan(thin.total);
    expect(rich.total).toBeLessThanOrEqual(100);
    expect(rich.parts.map((p) => p.key)).toEqual(['title', 'bullets', 'description', 'readability', 'compliance']);
  });
});

describe('computeCostUsd', () => {
  it('prices known models and returns null for unknown ones', () => {
    expect(computeCostUsd('anthropic', 'claude-opus-5-5', { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(6);
    expect(computeCostUsd('gemini', 'gemini-2.5-pro-001', { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBe(1.25);
    expect(computeCostUsd('anthropic', 'unknown-model', { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull();
  });
});

describe('prompts', () => {
  it('embeds the rules and wraps the listing as data', () => {
    expect(buildSystemPrompt()).toContain('at most 200 characters');
    const user = buildUserPrompt({ marketplace: 'US', ...original });
    expect(user).toContain('<listing>');
    expect(user).toContain('"brand": "Acme"');
  });
});

describe('OptimizerService', () => {
  it('returns a validated, scored result from one call and records cost', async () => {
    const llm = new FakeLlm([goodOutput]);
    const calls: ProviderCallRecord[] = [];
    const result = await new OptimizerService(llm, systemClock, 8000).optimize({ marketplace: 'US', listing: original, record: (c) => calls.push(c) });

    expect(llm.requests).toHaveLength(1);
    expect(result.output.title).toBe(goodOutput.title);
    expect(result.optimizedScore).toBeGreaterThan(result.originalScore);
    expect(result.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ operation: 'generate', status: 'succeeded', inputTokens: 1000, outputTokens: 2000, costUsd: 0.044 });
  });

  it('repairs once when the first answer breaks the rules', async () => {
    const bad = { ...goodOutput, title: `${goodOutput.title}! Best Seller`, bullets: goodOutput.bullets.slice(0, 3) };
    const llm = new FakeLlm([bad, goodOutput]);
    const calls: ProviderCallRecord[] = [];
    const result = await new OptimizerService(llm, systemClock, 8000).optimize({ marketplace: 'US', listing: original, record: (c) => calls.push(c) });

    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]!.messages.at(-1)!.content).toContain('bullets');
    expect(result.output.bullets).toHaveLength(5);
    expect(calls.map((c) => [c.operation, c.status])).toEqual([['generate', 'failed'], ['repair', 'succeeded']]);
  });

  it('fails with LLM_OUTPUT_INVALID when both attempts are unusable', async () => {
    const llm = new FakeLlm([{ nope: true }]);
    await expect(new OptimizerService(llm, systemClock, 8000).optimize({ marketplace: 'US', listing: original })).rejects.toMatchObject({ code: 'LLM_OUTPUT_INVALID' });
  });

  it('propagates provider failures as LLM_FAILED and records them', async () => {
    const llm = new FakeLlm([new AppError('LLM_FAILED', 'down')]);
    const calls: ProviderCallRecord[] = [];
    await expect(new OptimizerService(llm, systemClock, 8000).optimize({ marketplace: 'US', listing: original, record: (c) => calls.push(c) })).rejects.toMatchObject({ code: 'LLM_FAILED' });
    expect(calls[0]).toMatchObject({ status: 'failed', errorCode: 'LLM_FAILED' });
  });
});
