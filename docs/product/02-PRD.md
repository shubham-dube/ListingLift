# 02 — Product Requirements Document: ListingLift

> Status: **Draft for owner approval** · Version 1.0 · 2026-12-17
> Inputs: brief (`00-assignment-brief.md`), research (`../research/01-problem-research.md`), approved scope (`01-scope-proposal.md`), stack (`../decisions/0002-tech-stack.md`)

---

## 1. Overview

**ListingLift** turns any Amazon ASIN into an improved, Amazon-policy-compliant listing in under a minute, shows exactly what changed and why, and keeps a versioned history per product.

**Problem.** Listing copy drives Amazon search ranking and conversion, but rewriting it by hand is slow, inconsistent, and easy to get wrong against Amazon's changing style rules (title length, banned characters, prohibited claims). Agencies managing hundreds of ASINs have no simple record of what was changed, when, or whether it was an improvement.

**Solution.** Paste an ASIN → we fetch the live listing → an LLM rewrites title, bullets and description and suggests new keywords → a deterministic validator checks the output against Amazon rules → the user sees Original vs Optimized side by side with scores, diffs and issues → every run is stored and browsable.

## 2. Goals and non-goals

**Goals (v1)**
1. Reliable fetch of title, bullets, description for a given ASIN + marketplace, with clear, typed failure states.
2. High-quality optimized copy that is structurally valid 100% of the time and passes our compliance rules ≥ 95% of the time.
3. A clear side-by-side comparison that makes the improvement obvious.
4. Durable, queryable history per ASIN with cost and model metadata.
5. Production-ready foundations: modular, pluggable providers, observable, tested, deployable (Vercel + Cloud Run + Supabase).

**Non-goals (v1)**
- Writing changes back to Amazon (SP-API listing updates).
- User accounts, teams, billing (schema leaves room; built later).
- Bulk/CSV optimization, scheduled re-optimization.
- Image, A+ content, or backend-search-terms optimization (keywords are suggested, not pushed).
- Competitor / search-volume data (keyword suggestions are model-generated, labelled as such).

## 3. Users

| Persona | Need | Success looks like |
|---|---|---|
| Catalog specialist (agency) | Fast, compliant rewrite of a client listing | Copies optimized text into Seller Central without edits for rule violations |
| Account manager | Explain changes to a client | Shareable run page with before/after, score delta, rationale |
| Brand owner | Self-serve improvement | Trusts output: no invented claims, clear warnings |

## 4. User stories & acceptance criteria

### US-1 — Optimize an ASIN
*As a specialist, I enter an ASIN and get an optimized listing next to the original.*
- AC1: Input accepts a 10-char ASIN (case-insensitive) **or** an Amazon product URL, from which the ASIN and marketplace are extracted.
- AC2: Invalid input is rejected client-side and server-side with a clear message; no run is created.
- AC3: After submit, the user sees a progress state that moves through *Queued → Fetching listing → Optimizing & checking compliance → Done* (the real run status from the backend).
- AC4: On success the page shows Original | Optimized for title, bullets, description, and the 3–5 suggested keywords.
- AC5: A typical run completes in ≤ 30 s (p95) — target ≤ 15 s.
- AC6: Submitting twice by accident (double-click, retry) does not create duplicate runs (idempotency).

### US-2 — Understand the change
- AC1: Each optimized field shows character count against its limit.
- AC2: A word-level diff toggle highlights additions/removals vs the original.
- AC3: Each field shows a short rationale from the model.
- AC4: Compliance issues (if any) are listed per field with severity (error / warning) and rule name.
- AC5: Original and optimized listings each have a 0–100 quality score with a breakdown.
- AC6: Each field and the whole listing can be copied to clipboard in one click.

### US-3 — Handle failure gracefully
- AC1: Every failure maps to a stable error code with a human message and next action:
  `INVALID_ASIN`, `PRODUCT_NOT_FOUND`, `FETCH_BLOCKED`, `FETCH_FAILED`, `PARSE_FAILED`, `LLM_FAILED`, `LLM_OUTPUT_INVALID`, `RATE_LIMITED`, `INTERNAL`.
- AC2: Failed runs are stored with their error and are visible in history.
- AC3: Partial data is allowed: missing bullets or description produce a warning, not a failure; missing title is a failure (`PARSE_FAILED`).
- AC4: The user can retry a failed run in one click.

### US-4 — Browse history
- AC1: A History page lists products (ASIN, marketplace, title, last run time, number of runs, latest score), newest activity first, paginated.
- AC2: Searching by ASIN or title text filters the list.
- AC3: A product page shows a timeline of runs (time, status, model, score before → after, cost).
- AC4: Opening any run shows the same comparison view as US-1/US-2 (runs are immutable and re-viewable).
- AC5: A badge shows when the live listing changed between two runs (different snapshot).

### US-5 — Choose freshness
- AC1: If the listing was fetched recently (default TTL 6 h), the cached snapshot is reused and labelled "fetched X min ago".
- AC2: A "Force refresh" option re-fetches from Amazon.

### US-6 — Operate the system (operator / developer)
- AC1: `/health` (liveness) and `/ready` (DB reachable) endpoints.
- AC2: Each run records which providers were called, attempts, latency, token usage and USD cost.
- AC3: Logs are structured JSON with `requestId` and `runId`.
- AC4: Changing LLM provider/model or scraping provider requires config only, no code changes.

## 5. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-1 | Parse ASIN or Amazon URL; normalize to uppercase; validate `^[A-Z0-9]{10}$`; detect marketplace from URL TLD | P0 |
| FR-2 | Supported marketplaces (config): US (`amazon.com`) default, IN, UK, DE, CA, AE; more by config | P0 |
| FR-3 | Fetch listing via provider chain: direct HTML → proxy scraping API (if configured). Detect CAPTCHA on 200 responses, 404, 503/429, redirects to other ASINs | P0 |
| FR-4 | Extract title, bullets (ordered), description (+ brand, category path, main image URL when present) with a selector cascade; normalize whitespace/entities; drop boilerplate | P0 |
| FR-5 | Store fetched listing as an immutable, content-hashed snapshot; reuse within TTL unless forced | P0 |
| FR-6 | Generate optimized title, exactly 5 bullets, description, 3–5 new keywords, per-field rationale, change summary via LLM with schema-constrained JSON output | P0 |
| FR-7 | Validate output with Zod; on invalid/non-compliant output perform at most 1 repair call feeding back the issues | P0 |
| FR-8 | Compliance validator rules (configurable): title ≤ 200 chars; banned characters; word repeated > 2×; banned promotional/unsubstantiated phrases; emoji; bullet count & length (≤ 250 chars each); description ≤ 2000 chars; HTML/URLs/contact info; keywords not already present in original copy | P0 |
| FR-9 | Fact-drift check: numbers/units in output not present in source are flagged as warnings | P1 |
| FR-10 | Deterministic listing score (0–100) for original and optimized | P1 |
| FR-11 | LLM provider and model chosen by config; Anthropic default, Gemini supported; prompt version recorded per run | P0 |
| FR-12 | Record every external call (fetch + LLM) with tokens, latency, status and USD cost; run total cost | P0 |
| FR-13 | Runs are asynchronous: create returns immediately with run id; client polls run status | P0 |
| FR-14 | Idempotent run creation via `Idempotency-Key` header | P1 |
| FR-15 | History: product list (search, cursor pagination), product timeline, run detail | P0 |
| FR-16 | Retry a failed run (creates a new run for the same product) | P1 |
| FR-17 | Copy field / copy all; export run as JSON | P1 |

## 6. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | API p95 < 200 ms for reads; run p95 < 30 s end-to-end |
| Reliability | Every outbound call has a timeout; retries with exponential backoff + jitter for retryable errors only; runs never stay "in progress" forever (stale-run reaper marks them failed after 2 min) |
| Scalability | Stateless API (horizontal scaling on Cloud Run); all state in Postgres; execution model swappable to a durable queue (Cloud Tasks) without API changes; indexes for every query path; cursor pagination |
| Security | Secrets only via env / Secret Manager; Helmet-equivalent headers; CORS allow-list; per-IP rate limits (stricter on run creation); request size limits; Zod validation at every edge; parameterized SQL only; LLM output escaped on render; source listing treated as untrusted data in prompts |
| Cost control | Snapshot cache; one LLM call per run + max one repair; `max_tokens` cap; per-IP run rate limit; cost recorded per call |
| Observability | Structured logs (pino) with request/run ids; per-run provider call log in DB; health/readiness probes |
| Maintainability | Modular, ports & adapters; TypeScript strict; shared Zod contracts FE↔BE; ADRs for decisions |
| Testability | Unit tests for parser (HTML fixtures), validator, scorer, prompt builder; integration tests for API + Postgres; LLM/fetch mocked at ports; e2e smoke |
| Accessibility | WCAG 2.1 AA: keyboard navigation, focus states, contrast, `aria-live` progress |
| Responsiveness | Usable from 360 px to wide desktop; comparison columns stack on mobile |
| Portability | Runs locally with `docker compose` + `pnpm dev`; deployable as a container |

## 7. API surface (v1, summary — full spec in architecture doc)

| Method & path | Purpose |
|---|---|
| `POST /v1/runs` | Create a run `{ asin | url, marketplace?, forceRefresh? }` → `202 { run }` |
| `GET /v1/runs/:runId` | Run status + result (polled by client) |
| `POST /v1/runs/:runId/retry` | New run for the same product/options |
| `GET /v1/products?query=&cursor=&limit=` | History list |
| `GET /v1/products/:productId` | Product + latest snapshot |
| `GET /v1/products/:productId/runs?cursor=&limit=` | Product run timeline |
| `GET /v1/meta` | Marketplaces, active provider/model, limits (for UI) |
| `GET /health`, `GET /ready` | Probes |

## 8. UX principles (detailed in UI design doc)
- One primary action on the home screen: the ASIN box.
- Progress is always visible and honest (real step names from the backend).
- Comparison is the hero: aligned rows per field, diff toggle, counters, issues inline.
- Empty, loading, error, partial states are designed, not afterthoughts.
- Fast to read: typographic hierarchy, restrained colour (green = added/ok, amber = warning, red = error).

## 9. Success metrics
| Metric | Target |
|---|---|
| Run success rate (excluding invalid ASIN) | ≥ 90% with proxy provider configured |
| Output schema validity after repair | 100% |
| Output with zero compliance errors | ≥ 95% |
| Median score uplift (optimized − original) | ≥ +15 points |
| p95 run duration | ≤ 30 s |
| Median LLM cost per run | tracked; target < $0.05 at default model |

## 10. Release plan
| Milestone | Contents |
|---|---|
| M1 — Foundations | Monorepo, backend skeleton (config, logging, errors, DB, migrations), shared contracts |
| M2 — Fetch | Listing source module + fixtures + tests |
| M3 — Optimize | LLM providers, prompts, validator, scorer, cost tracking |
| M4 — Runs API | Run orchestration, run/product/history endpoints, reaper |
| M5 — UI | Design → Next.js app: optimize flow, comparison, history |
| M6 — Ship | Dockerfile, Cloud Run + Vercel config, README, deployment guide |

## 11. Risks
See research §3. Top: Amazon blocks Cloud Run IPs → proxy scraping provider is required in production (owner to supply a key: ScraperAPI / ScrapingBee / Zyte or similar).

## 12. Open questions
1. Which proxy scraping vendor to integrate first (proposal: ScraperAPI — simple URL API, free trial tier).
2. Default Anthropic model for optimization: proposal `claude-opus-5-5` (quality) with `claude-sonnet-5-5` / `claude-haiku-5-5` as cheaper config options — owner's cost call.
