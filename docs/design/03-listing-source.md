# 03 — Listing Source Module (M2)

> Status: Implemented · 2026-12-17 · Decision: ADR-0004 · Research: `docs/research/02-amazon-data-acquisition.md`

## Structure (`backend/src/modules/listing-source/`)
| File | Responsibility |
|---|---|
| `types.ts` | `ListingSource` port, `HtmlFetcher` transport interface, `ParsedListing` |
| `fetchers.ts` | `DirectHtmlFetcher` (browser headers, locale `Accept-Language`, timeout) · `ScraperApiFetcher` (vendor proxy, country code, optional JS render, key errors are non-retryable) |
| `html-listing-source.ts` | Fetch → `interpretPage` (classify → typed error or parse) → retry transient errors (2 attempts, backoff+jitter) → record every attempt with HTTP status + cost |
| `source-chain.ts` | Ordered fallback across sources; falls through only on `FETCH_BLOCKED`/`FETCH_FAILED` |
| `parser/selectors.ts` | All selectors + page signatures (single place to update on markup change) |
| `parser/extract.ts` | Pure `classifyPage(html, status)` and `extractListing(html, asin)` |
| `parser/normalize.ts` | Whitespace/zero-width clean-up, brand and `<title>` clean-up |

## Error mapping
| Page | Code | Retry in source | Next source |
|---|---|---|---|
| CAPTCHA (any status) | `FETCH_BLOCKED` | yes | yes |
| 429 / 5xx / dog page / network / timeout | `FETCH_FAILED` | yes | yes |
| 404 / "Looking for something?" | `PRODUCT_NOT_FOUND` | no | no |
| Product page without title | `PARSE_FAILED` | no | no |
| Vendor 401/403 | `FETCH_FAILED` (non-retryable) | no | yes |

## Warnings (stored on the snapshot)
`TITLE_FROM_META`, `BULLETS_MISSING`, `DESCRIPTION_MISSING`, `DESCRIPTION_FROM_APLUS`, `ASIN_REDIRECTED`.

## Tests
`test/unit/listing-parser.test.ts` (fixtures incl. a **real** CAPTCHA page), `test/unit/source-chain.test.ts` (fallback, retries, call records, stop on not-found). Live check: `pnpm smoke:fetch <ASIN> [marketplace]`.
