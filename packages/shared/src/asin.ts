import { DEFAULT_MARKETPLACE, marketplaceFromHost, type MarketplaceCode } from './marketplaces';

export const ASIN_PATTERN = /^[A-Z0-9]{10}$/;

export interface AsinInput {
  asin: string;
  /** Present only when the marketplace could be derived from a pasted URL. */
  marketplace?: MarketplaceCode;
}

const URL_ASIN_PATTERNS = [
  /\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i,
  /\/gp\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
  /\/gp\/aw\/d\/([A-Z0-9]{10})(?:[/?#]|$)/i,
  /\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
];

/**
 * Accepts a raw ASIN ("b08n5wrwnw") or an Amazon product URL and returns the
 * normalized ASIN (+ marketplace for URLs). Returns null when nothing valid is found.
 */
export function parseAsinInput(raw: string): AsinInput | null {
  const value = raw.trim();
  if (!value) return null;

  const upper = value.toUpperCase();
  if (ASIN_PATTERN.test(upper)) return { asin: upper };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (!/(^|\.)amazon\.[a-z.]+$/i.test(url.hostname)) return null;

  for (const pattern of URL_ASIN_PATTERNS) {
    const match = url.pathname.match(pattern);
    if (match?.[1]) {
      return {
        asin: match[1].toUpperCase(),
        marketplace: marketplaceFromHost(url.hostname) ?? DEFAULT_MARKETPLACE,
      };
    }
  }
  return null;
}
