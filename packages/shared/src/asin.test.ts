import { describe, expect, it } from 'vitest';
import { parseAsinInput } from './asin';

describe('parseAsinInput', () => {
  it('accepts raw ASINs case-insensitively', () => {
    expect(parseAsinInput(' b08n5wrwnw ')).toEqual({ asin: 'B08N5WRWNW' });
  });

  it('extracts ASIN and marketplace from product URLs', () => {
    expect(parseAsinInput('https://www.amazon.com/Some-Product/dp/B08N5WRWNW/ref=sr_1_1?x=1')).toEqual({
      asin: 'B08N5WRWNW',
      marketplace: 'US',
    });
    expect(parseAsinInput('amazon.in/gp/product/B0BSHF7WHW')).toEqual({
      asin: 'B0BSHF7WHW',
      marketplace: 'IN',
    });
    expect(parseAsinInput('https://www.amazon.co.uk/dp/B0BSHF7WHW')).toMatchObject({ marketplace: 'UK' });
  });

  it('rejects invalid input', () => {
    expect(parseAsinInput('')).toBeNull();
    expect(parseAsinInput('B08N5WRWN')).toBeNull();
    expect(parseAsinInput('https://example.com/dp/B08N5WRWNW')).toBeNull();
    expect(parseAsinInput('https://www.amazon.com/s?k=headphones')).toBeNull();
  });
});
