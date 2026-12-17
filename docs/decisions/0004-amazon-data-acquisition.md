# 0004 — Amazon data acquisition: tiered source chain, our parser at the core
- Status: Accepted (owner asked for research; implemented per this ADR, open for review)
- Date: 2026-12-17

## Context
Amazon serves CAPTCHA pages (HTTP 200) to datacenter IPs, so the API on Cloud Run cannot fetch listings directly. Research (`docs/research/02-amazon-data-acquisition.md`) shows market tools combine official APIs (where authorized) with commercial proxy/scraping infrastructure, and always cache.

## Decision
- One `ListingSource` port returning a normalized `ParsedListing`; a `SourceChain` tries configured sources in order, falling through only on blocking failures.
- v1 sources: `direct_html` (our fetch + our parser) and `scraper_html` (ScraperAPI fetch through its proxy pool + our parser). Vendor fetchers are adapters behind a small `HtmlFetcher` interface.
- Our parser (selector cascade + page classification) is shared by both, fixture-tested.
- Planned: `scraper_structured` (vendor parsed JSON) and `sp_api` (official, agency mode).
- Successful fetches are cached as content-hashed snapshots with TTL.

## Alternatives considered
- Direct fetch only: fails in production (measured).
- Headless browser on Cloud Run: heavy, still blocked by IP reputation.
- Structured vendor JSON only: no parser to maintain, but vendor lock-in, inconsistent fields, and the brief asks us to extract from the page.
- SP-API only: compliant but needs per-brand authorization; cannot look up arbitrary ASINs richly.

## Consequences
- Production needs a scraping vendor key (`SCRAPER_API_KEY`); without it the app works locally (residential IP) and degrades gracefully with `FETCH_BLOCKED` on Cloud Run.
- We maintain selectors; mitigated by fixture tests and a single selectors file.
