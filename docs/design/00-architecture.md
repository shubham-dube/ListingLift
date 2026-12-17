# 00 — System Architecture

> Status: **Draft for owner approval** · 2026-12-17
> Implements: PRD v1 (`../product/02-PRD.md`) · Stack: ADR-0002 · Execution model: ADR-0003

---

## 1. System context

```mermaid
flowchart LR
  U[User / browser] -->|HTTPS| FE[Next.js app<br/>Vercel]
  U -->|HTTPS JSON API<br/>CORS| API[ListingLift API<br/>Fastify on Cloud Run]
  API -->|SQL over TLS| DB[(PostgreSQL<br/>Supabase)]
  API -->|HTML GET| AMZ[Amazon product pages]
  API -->|HTML via proxy| PX[Scraping proxy API<br/>optional]
  PX --> AMZ
  API -->|Messages API| ANT[Anthropic]
  API -->|generateContent| GEM[Google Gemini]
  API -.->|secrets| SM[GCP Secret Manager]
```

- The **browser talks to the API directly** (`NEXT_PUBLIC_API_BASE_URL`, CORS allow-list). We do not proxy through Vercel: it would add a hop and hide the client IP from rate limiting.
- The Next.js app renders pages; all data comes from the API. No database access from the frontend.

## 2. Deployment topology

| Component | Where | Notes |
|---|---|---|
| Frontend | Vercel (project root `frontend/`) | Static + server components; env `NEXT_PUBLIC_API_BASE_URL` |
| API | Cloud Run service, container from `backend/Dockerfile` | `--no-cpu-throttling` (instance-based billing) so background runs keep CPU; concurrency 40; min instances 0–1; request timeout 60 s |
| Migrations | Cloud Run **job** (same image, `pnpm db:migrate`) run before each deploy | Never on app boot (multiple instances would race) |
| Database | Supabase Postgres | App uses the **transaction pooler** (port 6543, `prepare: false`); migrations use the **direct** connection (5432) |
| Secrets | Secret Manager → Cloud Run env | `DATABASE_URL`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `SCRAPER_API_KEY` |
| Local | `docker compose up` (Postgres) + `pnpm dev` | Same code paths; `.env` from `.env.example` |

## 3. Repository & module structure

```
packages/shared/      Zod schemas + types: API contracts, enums, error codes  (used by FE and BE)
backend/src/
  server.ts           boot: load config → build container → build app → listen → graceful shutdown
  app.ts              buildApp(container): Fastify instance, plugins, routes (no listen; used by tests)
  config/             env schema (Zod), typed frozen config
  container.ts        composition root: the only place concrete classes are constructed
  api/
    plugins/          request-id, security headers, CORS, rate-limit, error handler
    routes/           runs.routes.ts, products.routes.ts, meta.routes.ts, health.routes.ts
  modules/
    listing-source/   ListingSource port, HtmlListingSource (direct | scraper fetcher), SourceChain,
                      parser/ (selectors.ts, extract.ts, normalize.ts, detect.ts), asin.ts
    optimizer/        LlmProvider port, providers/{anthropic,gemini}.ts, prompts/v1.ts,
                      output-schema.ts, validator/ (rules), scorer.ts, fact-check.ts, pricing.ts,
                      optimizer.service.ts
    runs/             run.service.ts (orchestrator), dispatcher/ (in-process; cloud-tasks later),
                      reaper.ts
    history/          history.service.ts (read models)
  db/
    client.ts         postgres.js + drizzle
    schema.ts         Drizzle tables (source of truth for migrations)
    migrations/       generated SQL, committed
    repositories/     products.repo.ts, snapshots.repo.ts, runs.repo.ts, provider-calls.repo.ts
  lib/                logger, errors (AppError), retry, http, hash, clock, ids (uuidv7)
frontend/src/
  app/                routes: / (optimize), /runs/[runId], /history, /history/[productId]
  features/           optimize/, comparison/, history/  (components + hooks + api calls)
  components/ui/      design-system primitives (shadcn/ui based)
  lib/                api client (typed by shared schemas), diff, format
```

**Dependency rules (enforced by review; lint rule later):**
`api/routes → modules/*/service → ports (interfaces) ← adapters`; `service → db/repositories`; routes never touch repositories or providers directly; modules import each other only through their `index.ts`.

## 4. Core flow: a run

### 4.1 State machine

```mermaid
stateDiagram-v2
  [*] --> queued: POST /v1/runs
  queued --> fetching: worker claims run
  fetching --> optimizing: snapshot ready (cache hit or fetched)
  fetching --> failed: INVALID / NOT_FOUND / BLOCKED / PARSE_FAILED
  optimizing --> completed: output valid (+ ≤1 repair)
  optimizing --> failed: LLM_FAILED / LLM_OUTPUT_INVALID
  queued --> failed: RUN_TIMEOUT (reaper)
  fetching --> failed: RUN_TIMEOUT (reaper)
  optimizing --> failed: RUN_TIMEOUT (reaper)
  completed --> [*]
  failed --> [*]
```

Terminal states are immutable. "Retry" creates a **new** run; history stays truthful.

### 4.2 Sequence

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API (Fastify)
  participant R as RunService
  participant S as SourceChain
  participant O as OptimizerService
  participant D as Postgres
  B->>A: POST /v1/runs {asin|url, marketplace, forceRefresh} + Idempotency-Key
  A->>R: createRun()
  R->>D: tx: upsert product (bump last_run_at), insert run(queued)
  R-->>A: run
  A-->>B: 202 {run}
  R->>R: dispatcher.dispatch(runId)  (async)
  R->>D: claim: UPDATE runs SET status='fetching' WHERE id=? AND status='queued'
  alt fresh snapshot exists and !forceRefresh
    R->>D: select latest snapshot within TTL
  else
    R->>S: fetch(asin, marketplace)
    S-->>R: listing + call log (direct blocked → proxy ok)
    R->>D: upsert snapshot by (product, content_hash); insert provider_calls
  end
  R->>D: status='optimizing', snapshot_id
  R->>O: optimize(snapshot)
  O->>O: build prompt → LLM → Zod parse → validate → (repair ≤1) → fact-check → score
  O-->>R: result + call log (tokens, cost)
  R->>D: tx: insert provider_calls; UPDATE run SET status='completed', result…, total_cost
  loop every ~1 s until terminal
    B->>A: GET /v1/runs/:id
    A-->>B: {status, result?, error?}
  end
```

### 4.3 Execution model (ADR-0003)

- `RunDispatcher` port with one method: `dispatch(runId)`.
- **v1: `InProcessDispatcher`** — runs the job on the same instance, bounded by a semaphore (`RUN_MAX_CONCURRENCY`, default 8). Requires Cloud Run CPU always allocated (`--no-cpu-throttling`).
- **Safety nets that make it robust without a queue:**
  - *Atomic claim:* `UPDATE … WHERE status='queued'` — a run executes at most once even if dispatched twice.
  - *Heartbeat:* every state change bumps `updated_at`.
  - *Reaper:* every 60 s, any instance marks runs in a non-terminal state with `updated_at` older than `RUN_STALE_AFTER` (default 3 min) as `failed / RUN_TIMEOUT`. Covers crashes, deploys and scale-in.
  - *Graceful shutdown:* on `SIGTERM` stop accepting runs, wait up to 8 s for in-flight work, leave the rest to the reaper.
- **Later: `CloudTasksDispatcher`** — enqueue `POST /internal/runs/:id/execute` (OIDC-authenticated). Durable retries, global rate control, no CPU-allocation requirement. Same `RunService.execute(runId)`, so nothing else changes.
- **Progress to the client:** short polling of `GET /v1/runs/:id` (TanStack Query, 1 s). Chosen over SSE because it is stateless, works across instances and behind any proxy; the run row already carries the current step. SSE can be added later without schema changes.

## 5. Listing source module

> Decision and market research: ADR-0004, `docs/research/02-amazon-data-acquisition.md`.

```ts
interface ListingSource {
  readonly id: 'direct_html' | 'scraper_html';
  fetch(req: { asin: string; marketplace: Marketplace; signal: AbortSignal }): Promise<FetchedPage>; // raw HTML + final URL + status
}
```
- **SourceChain** tries sources in configured order (`LISTING_SOURCES=direct_html,scraper_html`). Moves to the next source only on *blocking-type* failures (`FETCH_BLOCKED`, `FETCH_FAILED` after retries); stops immediately on `PRODUCT_NOT_FOUND`. Each attempt is recorded as a `provider_call`.
- **Detection** (`detect.ts`) classifies the HTML *before* parsing: CAPTCHA (`validateCaptcha`, "Enter the characters you see below"), dog/503 page, not-found page, sign-in wall. (Verified 2026-12-17: Amazon returns CAPTCHA with HTTP 200 to datacenter IPs.)
- **Parser** (`extract.ts`) is a pure function `html → ParsedListing`, driven by `selectors.ts` (ordered selector cascade per field). Normalizer decodes entities, collapses whitespace, removes boilerplate. Fixture-tested.
- **Resolved ASIN:** canonical link / `data-asin` compared with requested ASIN; mismatch stored as a warning.
- **Retries:** per source, 2 retries on 503/429/network errors with exponential backoff + jitter, 10 s timeout per attempt (direct), 45 s (proxy, which renders slower).
- **Content hash:** `sha256(json(title, bullets, description))` after normalization → snapshot dedupe and "listing changed" detection.

## 6. Optimizer module

### 6.1 Provider port
```ts
interface LlmProvider {
  readonly id: 'anthropic' | 'gemini';
  generateJson(req: {
    model: string; system: string; user: string;
    jsonSchema: JsonSchema;          // derived from the Zod output schema
    maxOutputTokens: number; signal: AbortSignal;
  }): Promise<LlmResult>;           // { text, parsed?: unknown, model, stopReason, usage: TokenUsage, latencyMs }
}
type TokenUsage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };
```
- **Anthropic adapter (default):** official `@anthropic-ai/sdk`, structured outputs (`output_config.format` with JSON schema), adaptive thinking with `effort` from config, handles `stop_reason` `refusal` / `max_tokens` as typed errors, records the model actually served (`response.model`). Default model `claude-opus-5-5` (configurable: `claude-sonnet-5-5`, `claude-haiku-5-5`).
- **Gemini adapter:** official `@google/genai`, `responseMimeType: application/json` + response JSON schema; usage from `usageMetadata` (thinking tokens counted as output).
- Adding a provider = one adapter file + one line in `container.ts` + pricing entries.

### 6.2 Pipeline
1. **Prompt build** (`prompts/v1.ts`, `PROMPT_VERSION = "optimize-v1"`): system = role + Amazon rules checklist (generated from the same rule config the validator uses, so prompt and validator never drift) + grounding rules; user = original listing as delimited JSON data, marketplace, brand, category.
2. **Generate** via provider (schema-constrained).
3. **Parse** with Zod (`OptimizedListingSchema`) — never trust provider-side validation alone.
4. **Validate** with rule engine → `Issue[] {field, rule, severity, message}`.
5. **Repair** (max 1): if parse failed or any `error`-severity issue → second call with the previous output and the issue list. Keep the better result (fewer errors).
6. **Fact-check** (P1): numbers + units in output absent from source → `warning` issues.
7. **Score** original and optimized (deterministic, versioned).
8. Return result + provider-call records.

### 6.3 Cost tracking
- `pricing.ts`: catalog keyed by `provider:model` with USD per 1M tokens for input, output, cache read, cache write (values verified at implementation; e.g. `anthropic:claude-opus-5-5` = $4 in / $20 out / $0.20 cache read).
- Each provider call stores token counts **and** computed `cost_usd` at call time (prices change; history must not). Unknown model → `cost_usd = null` + warning log.
- Scraping proxy calls store `cost_usd` from `SCRAPER_COST_PER_REQUEST_USD` config.
- Run stores `total_cost_usd` (sum, written once at the terminal transition).

## 7. API conventions

- Base path `/v1`. JSON only. Request/response schemas from `packages/shared` (Zod) → Fastify validates both directions.
- **Error envelope:** `{ "error": { "code": "FETCH_BLOCKED", "message": "…", "requestId": "…", "details"?: {…} } }`.
- **Pagination:** cursor-based `?limit=20&cursor=<opaque>` → `{ items, nextCursor }`. Cursor = base64url of `(sortKey, id)` for stable keyset pagination.
- **Idempotency:** `Idempotency-Key` header on `POST /v1/runs`; reusing a key returns the original run (`200`) instead of creating a new one (keys are client-generated UUIDs; unique index in DB).
- **Rate limits:** `@fastify/rate-limit` — global 120 req/min/IP; `POST /v1/runs` 10/min/IP; headers `RateLimit-*`; 429 → `RATE_LIMITED`.
- IDs are UUIDv7 (time-ordered; safe to expose).
- Timestamps ISO-8601 UTC.

### Error taxonomy

| Code | HTTP | Retryable | Raised by |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | no | request validation |
| `INVALID_ASIN` | 400 | no | ASIN/URL parser |
| `NOT_FOUND` | 404 | no | unknown run/product id |
| `RATE_LIMITED` | 429 | yes | rate limiter |
| `PRODUCT_NOT_FOUND` | run error | no | Amazon 404 / not-found page |
| `FETCH_BLOCKED` | run error | yes | CAPTCHA/robot check on all sources |
| `FETCH_FAILED` | run error | yes | network/5xx after retries |
| `PARSE_FAILED` | run error | no | no title extracted |
| `LLM_FAILED` | run error | yes | provider error/refusal/timeout |
| `LLM_OUTPUT_INVALID` | run error | yes | schema-invalid after repair |
| `RUN_TIMEOUT` | run error | yes | reaper |
| `INTERNAL` | 500 / run error | — | unexpected |

## 8. Configuration (env, validated at boot)

| Var | Default | Purpose |
|---|---|---|
| `NODE_ENV`, `PORT`, `LOG_LEVEL` | `development`, `8080`, `info` | runtime |
| `DATABASE_URL` | — | pooled connection (app) |
| `DATABASE_MIGRATION_URL` | `DATABASE_URL` | direct connection (migrations) |
| `CORS_ORIGINS` | `http://localhost:3000` | comma list |
| `LLM_PROVIDER` | `anthropic` | `anthropic` \| `gemini` |
| `LLM_MODEL` | `claude-opus-5-5` | model id for the active provider |
| `LLM_EFFORT` | `medium` | Anthropic effort |
| `LLM_MAX_OUTPUT_TOKENS` | `8000` | cap |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | — | required for the active provider only |
| `LISTING_SOURCES` | `direct_html` | ordered chain, e.g. `direct_html,scraper_html` |
| `SCRAPER_API_KEY`, `SCRAPER_COST_PER_REQUEST_USD` | —, `0` | proxy provider |
| `SNAPSHOT_TTL_MINUTES` | `360` | cache |
| `RUN_MAX_CONCURRENCY`, `RUN_STALE_AFTER_SECONDS` | `8`, `180` | execution |
| `RATE_LIMIT_RUNS_PER_MINUTE` | `10` | abuse/cost control |

## 9. Cross-cutting concerns

- **Logging:** Fastify's pino logger; `requestId` from `X-Request-Id` or generated; child loggers carry `runId`; secrets redacted via pino `redact` paths. Prompts/completions logged only at `debug`.
- **Security:** `@fastify/helmet`, `@fastify/cors` allow-list, `@fastify/rate-limit`, body limit 16 KB, Zod on all inputs, Drizzle parameterized queries, LLM output rendered as text (React escapes; no `dangerouslySetInnerHTML`), prompt injection defence (listing passed as data; output schema-constrained; validator strips URLs/HTML).
- **Resilience:** `AbortSignal` timeouts on every outbound call; retry helper with backoff + full jitter, retrying only errors marked retryable; DB pool sized for Cloud Run concurrency (max 10 per instance against the pooler).
- **Scalability:** API stateless → horizontal scale on Cloud Run; Supabase pooler absorbs connection fan-out; queries index-backed with keyset pagination; heavy work bounded per instance; dispatcher swappable to Cloud Tasks for durable, globally rate-limited execution.
- **Testing seams:** `buildApp(container)` lets tests inject fakes for `ListingSource`, `LlmProvider`, `Clock`, `IdGenerator`.

## 10. Future evolution (designed for, not built)
| Need | Path |
|---|---|
| Accounts / teams | Add `workspaces` + `users`; add `workspace_id` to `products` (single migration + backfill) |
| Durable queue | `CloudTasksDispatcher` |
| Official data | `SpApiCatalogSource` adapter in the chain |
| Live progress push | SSE endpoint reading run state |
| Bulk optimize | Batch endpoint creating N runs; Anthropic Message Batches for 50% cost |
| Prompt A/B | Prompt version already recorded per run; add assignment logic |
