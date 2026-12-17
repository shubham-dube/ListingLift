/** Text clean-up shared by all extracted fields. */
export function cleanText(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '') // zero-width & bidi marks
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Single-line variant for titles and bullets. */
export const cleanLine = (value: string | undefined | null): string => cleanText(value).replace(/\s*\n\s*/g, ' ');

export function cleanBrand(value: string): string | null {
  const brand = cleanLine(value)
    .replace(/^visit the\s+/i, '')
    .replace(/\s+store$/i, '')
    .replace(/^brand:\s*/i, '')
    .replace(/^by\s+/i, '')
    .trim();
  return brand || null;
}

/** Amazon <title> looks like "Amazon.com: Product Name : Category". */
export function titleFromDocumentTitle(value: string): string {
  return cleanLine(value)
    .replace(/^amazon\.[a-z.]+\s*:\s*/i, '')
    .replace(/\s*:\s*[^:]{1,60}$/, '')
    .trim();
}
