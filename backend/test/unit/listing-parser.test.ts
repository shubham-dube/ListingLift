import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyPage, extractListing } from '../../src/modules/listing-source/parser/extract';
import { interpretPage } from '../../src/modules/listing-source/html-listing-source';
import { AppError } from '../../src/lib/errors';

const fixture = (name: string) => readFileSync(path.join(__dirname, '../fixtures/amazon', name), 'utf8');

describe('classifyPage', () => {
  it('detects the real CAPTCHA page even with HTTP 200', () => {
    expect(classifyPage(fixture('captcha.html'), 200)).toBe('captcha');
  });
  it('detects not-found and error pages', () => {
    expect(classifyPage(fixture('not-found.html'), 404)).toBe('not_found');
    expect(classifyPage(fixture('not-found.html'), 200)).toBe('not_found');
    expect(classifyPage(fixture('dog-page.html'), 503)).toBe('error_page');
  });
  it('treats product pages as products', () => {
    expect(classifyPage(fixture('product-standard.html'), 200)).toBe('product');
  });
});

describe('extractListing', () => {
  it('extracts all fields from a standard page', () => {
    const listing = extractListing(fixture('product-standard.html'), 'B0TESTSTD1');
    expect(listing.title).toBe(
      'Acme Wireless Earbuds, Bluetooth 5.3 Headphones with 40H Playtime, IPX7 Waterproof Earphones',
    );
    expect(listing.bullets).toHaveLength(5);
    expect(listing.bullets[0]).toBe('40-HOUR PLAYTIME: Up to 8 hours per charge and 32 more with the compact case.');
    expect(listing.bullets.join(' ')).not.toMatch(/make sure this fits/i);
    expect(listing.description).toBe(
      'Acme earbuds deliver balanced sound with 10 mm drivers.\n\nThe charging case supports USB-C fast charging: 10 minutes gives 2 hours of music.',
    );
    expect(listing.brand).toBe('Acme');
    expect(listing.categoryPath).toEqual(['Electronics', 'Headphones, Earbuds & Accessories']);
    expect(listing.imageUrl).toBe('https://m.media-amazon.com/images/I/61hires.jpg');
    expect(listing.resolvedAsin).toBe('B0TESTSTD1');
    expect(listing.warnings).toEqual([]);
  });

  it('reads book descriptions and flags missing bullets', () => {
    const listing = extractListing(fixture('product-book.html'), '0000000001');
    expect(listing.title).toBe('The Quiet Garden: A Novel');
    expect(listing.bullets).toEqual([]);
    expect(listing.description).toContain('A moving story about family');
    expect(listing.warnings).toEqual(['BULLETS_MISSING']);
  });

  it('falls back to A+ content and flags variation redirects', () => {
    const listing = extractListing(fixture('product-aplus-only.html'), 'B0REQUEST1');
    expect(listing.title).toBe('Zen Steel Water Bottle 1L');
    expect(listing.brand).toBe('Zen');
    expect(listing.description).toContain('Double-wall vacuum insulation');
    expect(listing.description).not.toContain('.x{}');
    expect(listing.warnings).toEqual(expect.arrayContaining(['BULLETS_MISSING', 'DESCRIPTION_FROM_APLUS', 'ASIN_REDIRECTED']));
    expect(listing.resolvedAsin).toBe('B0VARIANT2');
  });

  it('falls back to the document title', () => {
    const listing = extractListing('<html><head><title>Amazon.com: Plain Thing : Home</title></head></html>', 'B000000000');
    expect(listing.title).toBe('Plain Thing');
    expect(listing.warnings).toContain('TITLE_FROM_META');
  });
});

describe('real Amazon pages (captured 2026-12-17)', () => {
  it('parses a live product page (AirPods Pro 2)', () => {
    const html = fixture('live-B0D1XD1ZV3.html');
    expect(classifyPage(html, 200)).toBe('product');
    const listing = extractListing(html, 'B0D1XD1ZV3');
    expect(listing.title).toMatch(/^Apple AirPods Pro 2 Wireless Earbuds, Active Noise Cancellation/);
    expect(listing.bullets).toHaveLength(10);
    expect(listing.bullets[0]).toMatch(/^PIONEERING HEARING — /);
    expect(listing.brand).toBe('Apple');
    expect(listing.imageUrl).toMatch(/^https:\/\/m\.media-amazon\.com\/images\/I\//);
    expect(listing.resolvedAsin).toBe('B0D1XD1ZV3');
    // This listing has no plain description (A+ brand story only) — reported, not fatal.
    expect(listing.warnings).toEqual(['DESCRIPTION_MISSING']);
  });

  it('classifies the live 404 page as not found (the brief\'s sample ASIN is gone)', () => {
    expect(classifyPage(fixture('live-not-found-B08N5WRWNW.html'), 404)).toBe('not_found');
  });
});

describe('interpretPage', () => {
  const codeOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return (error as AppError).code;
    }
    return 'NO_ERROR';
  };
  it('maps page kinds to typed errors', () => {
    expect(codeOf(() => interpretPage(fixture('captcha.html'), 200, 'B08N5WRWNW'))).toBe('FETCH_BLOCKED');
    expect(codeOf(() => interpretPage(fixture('not-found.html'), 404, 'B000000000'))).toBe('PRODUCT_NOT_FOUND');
    expect(codeOf(() => interpretPage(fixture('dog-page.html'), 503, 'B000000000'))).toBe('FETCH_FAILED');
    expect(codeOf(() => interpretPage('<html><body>nothing</body></html>', 200, 'B000000000'))).toBe('PARSE_FAILED');
    expect(codeOf(() => interpretPage(fixture('product-standard.html'), 200, 'B0TESTSTD1'))).toBe('NO_ERROR');
  });
});
