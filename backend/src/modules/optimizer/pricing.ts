import type { TokenUsage } from './llm';

/** USD per 1M tokens. Verify against provider pricing pages when changing models. */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/**
 * Pricing catalog keyed by `provider:model`. Each call stores its computed cost,
 * so changing a price here never rewrites history (DB design §9).
 * Anthropic prices: platform pricing as of 2026-11. Gemini prices: standard tier ≤200K context.
 */
export const PRICING: Record<string, ModelPrice> = {
  'anthropic:claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'anthropic:claude-opus-5': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  'anthropic:claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  'anthropic:claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'anthropic:claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'anthropic:claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'gemini:gemini-2.5-pro': { input: 1.25, output: 10, cacheRead: 0.31, cacheWrite: 0 },
  'gemini:gemini-2.5-flash': { input: 0.3, output: 2.5, cacheRead: 0.075, cacheWrite: 0 },
};

/** Strips version suffixes some providers report (e.g. "gemini-2.5-pro-001"). */
function lookup(provider: string, model: string): ModelPrice | undefined {
  const exact = PRICING[`${provider}:${model}`];
  if (exact) return exact;
  const key = Object.keys(PRICING)
    .filter((k) => k.startsWith(`${provider}:`) && model.startsWith(k.slice(provider.length + 1)))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PRICING[key] : undefined;
}

/** Returns USD cost rounded to 6 decimals, or null if the model is not priced. */
export function computeCostUsd(provider: string, model: string, usage: TokenUsage): number | null {
  const price = lookup(provider, model);
  if (!price) return null;
  const cost =
    (usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheReadTokens * price.cacheRead +
      usage.cacheWriteTokens * price.cacheWrite) /
    1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}
