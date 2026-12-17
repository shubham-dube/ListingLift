/**
 * Supported Amazon marketplaces. Adding one is a data change here only.
 * `code` is the stable identifier stored in the database (2 uppercase letters).
 */
export const MARKETPLACES = {
  US: { code: 'US', domain: 'www.amazon.com', label: 'United States', locale: 'en-US' },
  IN: { code: 'IN', domain: 'www.amazon.in', label: 'India', locale: 'en-IN' },
  UK: { code: 'UK', domain: 'www.amazon.co.uk', label: 'United Kingdom', locale: 'en-GB' },
  DE: { code: 'DE', domain: 'www.amazon.de', label: 'Germany', locale: 'de-DE' },
  CA: { code: 'CA', domain: 'www.amazon.ca', label: 'Canada', locale: 'en-CA' },
  AE: { code: 'AE', domain: 'www.amazon.ae', label: 'United Arab Emirates', locale: 'en-AE' },
} as const;

export type MarketplaceCode = keyof typeof MARKETPLACES;
export const MARKETPLACE_CODES = Object.keys(MARKETPLACES) as MarketplaceCode[];
export const DEFAULT_MARKETPLACE: MarketplaceCode = 'US';

export function marketplaceFromHost(host: string): MarketplaceCode | undefined {
  const h = host.toLowerCase().replace(/^smile\./, 'www.').replace(/^(?!www\.)/, 'www.');
  return MARKETPLACE_CODES.find((code) => MARKETPLACES[code].domain === h);
}
