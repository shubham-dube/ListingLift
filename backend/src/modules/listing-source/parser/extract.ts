import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import type { ParsedListing } from '../types';
import { BULLET_NOISE, PAGE_SIGNATURES, SELECTORS } from './selectors';
import { cleanBrand, cleanLine, cleanText, titleFromDocumentTitle } from './normalize';

export type PageKind = 'product' | 'captcha' | 'not_found' | 'error_page';

/** Classifies a page before parsing. Amazon serves CAPTCHA with HTTP 200, so the body decides. */
export function classifyPage(html: string, httpStatus: number): PageKind {
  const head = html.slice(0, 200_000);
  // A real 404 wins over everything (Amazon's 404 page shares footer text with the robot check).
  if (httpStatus === 404) return 'not_found';
  if (PAGE_SIGNATURES.captcha.some((re) => re.test(head)) && !/id="productTitle"/.test(head)) return 'captcha';
  if (PAGE_SIGNATURES.dogPage.some((re) => re.test(head)) && !/id="productTitle"/.test(head)) {
    return httpStatus === 404 ? 'not_found' : 'error_page';
  }
  if (PAGE_SIGNATURES.notFound.some((re) => re.test(head)) && !/id="productTitle"/.test(head)) return 'not_found';
  return 'product';
}

const firstText = ($: CheerioAPI, selectors: readonly string[]): string => {
  for (const selector of selectors) {
    const text = cleanLine($(selector).first().text());
    if (text) return text;
  }
  return '';
};

/** Extracts block text keeping paragraph breaks (for descriptions). */
function blockText($: CheerioAPI, selector: string): string {
  const root = $(selector).first();
  if (!root.length) return '';
  root.find('script, style, noscript').remove();
  const blocks: string[] = [];
  root.find('p, li, h1, h2, h3, h4, h5, span.a-text-bold, td').each((_, el) => {
    const text = cleanLine($(el).text());
    if (text && !blocks.includes(text)) blocks.push(text);
  });
  const joined = blocks.length ? blocks.join('\n\n') : cleanText(root.text());
  return cleanText(joined);
}

function extractBullets($: CheerioAPI): string[] {
  for (const selector of SELECTORS.bullets) {
    const items = $(selector)
      .map((_, el) => cleanLine($(el).text()))
      .get()
      .filter((text) => text.length > 0 && !BULLET_NOISE.some((re) => re.test(text)));
    if (items.length) return [...new Set(items)];
  }
  return [];
}

function extractDescription($: CheerioAPI): { text: string | null; fromAplus: boolean } {
  for (const selector of SELECTORS.description) {
    const text = blockText($, selector).replace(/^product description\s*/i, '');
    if (text) return { text, fromAplus: false };
  }
  for (const selector of SELECTORS.bookDescription) {
    const el = $(selector).first();
    if (!el.length) continue;
    // <noscript> content is raw HTML text; parse it once more.
    const text = selector.endsWith('noscript') ? cleanText(cheerio.load(el.text()).root().text()) : blockText($, selector);
    if (text) return { text, fromAplus: false };
  }
  for (const selector of SELECTORS.aplus) {
    const text = blockText($, selector).replace(/^from the (brand|manufacturer)\s*/i, '');
    if (text.length >= 40) return { text: text.slice(0, 4000), fromAplus: true };
  }
  return { text: null, fromAplus: false };
}

function extractImage($: CheerioAPI): string | null {
  for (const selector of SELECTORS.image) {
    const el = $(selector).first();
    if (!el.length) continue;
    const hiRes = el.attr('data-old-hires');
    if (hiRes) return hiRes;
    const dynamic = el.attr('data-a-dynamic-image');
    if (dynamic) {
      try {
        const urls = Object.keys(JSON.parse(dynamic) as Record<string, unknown>);
        if (urls[0]) return urls[0];
      } catch {
        /* fall through */
      }
    }
    const src = el.attr('src');
    if (src && !src.startsWith('data:')) return src;
  }
  return null;
}

function extractResolvedAsin($: CheerioAPI): string | null {
  const canonical = $(SELECTORS.canonical).attr('href') ?? '';
  const match = canonical.match(/\/dp\/([A-Z0-9]{10})/i);
  if (match?.[1]) return match[1].toUpperCase();
  for (const selector of SELECTORS.asinInput) {
    const value = $(selector).attr('value');
    if (value && /^[A-Z0-9]{10}$/i.test(value)) return value.toUpperCase();
  }
  return null;
}

/**
 * Pure function: product-page HTML → ParsedListing. Returns `null` title as an
 * empty string; callers treat that as PARSE_FAILED.
 */
export function extractListing(html: string, requestedAsin: string): ParsedListing {
  const $ = cheerio.load(html);
  const warnings: string[] = [];

  let title = firstText($, SELECTORS.title);
  if (!title) {
    const metaTitle = $('meta[name="title"]').attr('content') ?? $('title').first().text();
    title = metaTitle ? titleFromDocumentTitle(metaTitle) : '';
    if (title) warnings.push('TITLE_FROM_META');
  }

  const bullets = extractBullets($);
  if (!bullets.length) warnings.push('BULLETS_MISSING');

  const description = extractDescription($);
  if (!description.text) warnings.push('DESCRIPTION_MISSING');
  if (description.fromAplus) warnings.push('DESCRIPTION_FROM_APLUS');

  const brandRaw = firstText($, SELECTORS.brand);
  const categoryPath = $(SELECTORS.breadcrumb.join(', '))
    .map((_, el) => cleanLine($(el).text()))
    .get()
    .filter(Boolean);

  const resolvedAsin = extractResolvedAsin($);
  if (resolvedAsin && resolvedAsin !== requestedAsin) warnings.push('ASIN_REDIRECTED');

  return {
    title,
    bullets,
    description: description.text,
    brand: brandRaw ? cleanBrand(brandRaw) : null,
    categoryPath: [...new Set(categoryPath)],
    imageUrl: extractImage($),
    resolvedAsin,
    warnings,
  };
}
