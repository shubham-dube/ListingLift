# 01 — Database Design (PostgreSQL)

> Status: **Draft for owner approval — no code until approved** · 2026-12-17
> Engine: PostgreSQL 15+ (Supabase in prod, `postgres:17` locally) · Migrations: Drizzle (`drizzle-kit generate`, SQL committed)
> Implements: PRD FR-5, FR-11–FR-16, US-4, US-6 · Architecture §4–§6

---

## 1. Design principles

1. **Separate what Amazon showed from what we generated.** A *snapshot* is an immutable, content-hashed copy of the live listing; a *run* is one optimization attempt that points at the snapshot it used. Re-running an unchanged listing reuses the snapshot; a changed listing produces a new one → "listing changed" detection for free.
2. **Runs are immutable once terminal.** Retry = new run. History never rewrites itself.
3. **Every external call is a row.** Fetch attempts and LLM calls (with tokens and USD cost) are logged per run → debugging, fallback visibility, cost tracking.
4. **Model every column from a query or a screen.** No speculative tables or columns; each one below lists the requirement it serves.
5. **Constraints in the database, not only in code.** Uniqueness, FKs, CHECKs for state consistency, enums for closed sets.
6. **Stable typed columns for the core artifact, `jsonb` for evolving detail.** Title/bullets/description are typed columns; keyword rationale, issues and score breakdowns are `jsonb` because their shape evolves with prompt and scorer versions.

## 2. Entity-relationship diagram

```mermaid
erDiagram
  products ||--o{ listing_snapshots : "has versions"
  products ||--o{ runs : "optimized by"
  listing_snapshots ||--o{ runs : "input of"
  runs ||--o{ provider_calls : "made"

  products {
    uuid id PK
    text marketplace "US, IN, UK…"
    text asin
    text title "latest fetched title (denorm)"
    timestamptz created_at
    timestamptz last_run_at "denorm, history ordering"
  }
  listing_snapshots {
    uuid id PK
    uuid product_id FK
    text content_hash "sha256 hex, unique per product"
    text title
    text_array bullets
    text description "nullable"
    text brand "nullable"
    text_array category_path
    text image_url "nullable"
    text_array extraction_warnings
    timestamptz first_seen_at
    timestamptz last_seen_at
  }
  runs {
    uuid id PK
    uuid product_id FK
    uuid snapshot_id FK "null until fetched"
    run_status status
    boolean force_refresh
    text idempotency_key "unique, nullable"
    text llm_provider
    text llm_model
    text prompt_version
    text optimized_title
    text_array optimized_bullets
    text optimized_description
    jsonb keywords
    jsonb rationale
    text change_summary
    jsonb issues
    smallint original_score
    smallint optimized_score
    jsonb score_breakdown
    text error_code
    text error_message
    numeric total_cost_usd
    timestamptz created_at
    timestamptz updated_at
    timestamptz started_at
    timestamptz finished_at
  }
  provider_calls {
    uuid id PK
    uuid run_id FK
    provider_operation operation
    text provider
    text model
    smallint attempt
    provider_call_status status
    text error_code
    smallint http_status
    integer input_tokens
    integer output_tokens
    integer cache_read_tokens
    integer cache_write_tokens
    numeric cost_usd
    timestamptz started_at
    integer duration_ms
  }
```

## 3. Enum types

| Type | Values | Why an enum |
|---|---|---|
| `run_status` | `queued`, `fetching`, `optimizing`, `completed`, `failed` | Closed lifecycle (architecture §4.1); drives CHECKs and the UI stepper |
| `provider_operation` | `fetch_listing`, `generate`, `repair` | Closed set of things a run does externally |
| `provider_call_status` | `succeeded`, `failed` | Closed |

Open sets are `text` validated by the app (Zod) so adding a provider, model or marketplace never needs a migration: `provider`, `llm_provider`, `llm_model`, `marketplace` (format-checked), `error_code`.

## 4. Tables

### 4.1 `products` — one row per (marketplace, ASIN)

| Column | Type | Null | Default | Serves |
|---|---|---|---|---|
| `id` | `uuid` | no | app (UUIDv7) | PK; exposed in URLs (`/history/:productId`) |
| `marketplace` | `text` | no | — | Same ASIN differs per marketplace (FR-2). `CHECK (marketplace ~ '^[A-Z]{2}$')` |
| `asin` | `text` | no | — | FR-1. `CHECK (asin ~ '^[A-Z0-9]{10}$')` |
| `title` | `text` | yes | — | **Denormalized** latest fetched title: history list display + search (US-4 AC1–2) without joining snapshots. Null until first successful fetch. Updated in the same transaction that stores a new snapshot |
| `created_at` | `timestamptz` | no | `now()` | audit |
| `last_run_at` | `timestamptz` | no | `now()` | **Denormalized** for "newest activity first" ordering + keyset pagination of the history list (US-4 AC1). Bumped in the run-creation transaction |

Constraints & indexes
- `UNIQUE (marketplace, asin)` — identity; serves the upsert on run creation.
- `INDEX products_last_run_idx (last_run_at DESC, id DESC)` — history list pagination.
- `GIN products_search_trgm_idx ((asin || ' ' || coalesce(title, '')) gin_trgm_ops)` — search by ASIN fragment or title words with `ILIKE` (needs `pg_trgm`, available on Supabase).

*Why the two denormalized columns?* Without them, ordering products by latest activity requires aggregating all runs (`max(created_at) … GROUP BY`) on every page load — O(total runs). With them it is an index scan of 20 rows. Both are written in transactions that already touch the row, so they cannot drift.

### 4.2 `listing_snapshots` — immutable copies of the live listing

| Column | Type | Null | Default | Serves |
|---|---|---|---|---|
| `id` | `uuid` | no | app | PK |
| `product_id` | `uuid` | no | — | FK → `products(id)` `ON DELETE CASCADE` |
| `content_hash` | `text` | no | — | sha256 (hex) of the normalized content columns below → dedupe + change detection (US-4 AC5). `CHECK (length(content_hash) = 64)` |
| `title` | `text` | no | — | Original title (brief). A fetch without a title is a failure, so never null |
| `bullets` | `text[]` | no | `'{}'` | Original bullets, **ordered**. Empty array = none found (warning, not failure) |
| `description` | `text` | yes | — | Original description; null = not present on page |
| `brand` | `text` | yes | — | Prompt context + UI |
| `category_path` | `text[]` | no | `'{}'` | Breadcrumb, e.g. `{Electronics, Headphones}`; prompt context + UI |
| `image_url` | `text` | yes | — | Product image in UI header |
| `extraction_warnings` | `text[]` | no | `'{}'` | Codes like `BULLETS_MISSING`, `DESCRIPTION_FROM_APLUS`, `ASIN_REDIRECTED` (US-3 AC3) |
| `first_seen_at` | `timestamptz` | no | `now()` | When this exact content was first fetched |
| `last_seen_at` | `timestamptz` | no | `now()` | Last time a fetch returned this content → cache TTL check (US-5) |

Constraints & indexes
- `UNIQUE (product_id, content_hash)` — same content is stored once; re-fetch does `ON CONFLICT … DO UPDATE SET last_seen_at = now()`.
- `INDEX snapshots_product_seen_idx (product_id, last_seen_at DESC)` — "latest snapshot for product" (cache lookup, product page).

*Why `text[]` for bullets instead of a child table?* Bullets are always read and written as one ordered unit, never queried individually; an array keeps order, has no join, and stays atomic with the snapshot. A child table would add a join and ordering column for no query benefit.

*Why not store raw HTML?* Large (0.5–2 MB/page), contains no data we use after parsing, and belongs in object storage if ever needed for debugging. Parser fixtures live in the repo instead.

### 4.3 `runs` — one optimization attempt

| Column | Type | Null | Default | Serves |
|---|---|---|---|---|
| `id` | `uuid` | no | app | PK; `/runs/:runId` |
| `product_id` | `uuid` | no | — | FK → `products(id)` `ON DELETE CASCADE`; timeline |
| `snapshot_id` | `uuid` | yes | — | FK → `listing_snapshots(id)`; null until the fetch step succeeds (a run can fail before it) |
| `status` | `run_status` | no | `'queued'` | Lifecycle + UI stepper |
| `force_refresh` | `boolean` | no | `false` | Request option; needed by the executor and by "retry with same options" (FR-16) |
| `idempotency_key` | `text` | yes | — | FR-14. Unique when present |
| `llm_provider` | `text` | no | — | Which provider was configured for this run (history display, FR-11) |
| `llm_model` | `text` | no | — | Requested model. The model actually served (e.g. after a server-side fallback) is on `provider_calls.model` |
| `prompt_version` | `text` | no | — | e.g. `optimize-v1` — reproducibility, prompt A/B later |
| `optimized_title` | `text` | yes | — | Output (brief) |
| `optimized_bullets` | `text[]` | yes | — | Output, ordered (brief) |
| `optimized_description` | `text` | yes | — | Output (brief) |
| `keywords` | `jsonb` | yes | — | `[{ "term": "…", "rationale": "…" }]` (3–5) (brief) |
| `rationale` | `jsonb` | yes | — | `{ "title": "…", "bullets": "…", "description": "…" }` (US-2 AC3) |
| `change_summary` | `text` | yes | — | One-paragraph summary for the run header |
| `issues` | `jsonb` | yes | — | `[{ "field", "rule", "severity", "message" }]` from validator + fact-check on the optimized output (US-2 AC4). `[]` = clean |
| `original_score` | `smallint` | yes | — | 0–100 (US-2 AC5); a column because history lists show it |
| `optimized_score` | `smallint` | yes | — | 0–100; same |
| `score_breakdown` | `jsonb` | yes | — | `{ "version": 1, "original": {…}, "optimized": {…} }` — detail view only, shape versioned |
| `error_code` | `text` | yes | — | Stable code (architecture §7) when failed |
| `error_message` | `text` | yes | — | Safe, user-facing message |
| `total_cost_usd` | `numeric(12,6)` | yes | — | Sum of `provider_calls.cost_usd`, written once at the terminal transition (US-6 AC2). Denormalized because timelines show it per run |
| `created_at` | `timestamptz` | no | `now()` | Timeline order |
| `updated_at` | `timestamptz` | no | `now()` | **Heartbeat**: bumped on each state change; reaper uses it (ADR-0003) |
| `started_at` | `timestamptz` | yes | — | Set when a worker claims the run (queue wait vs work time) |
| `finished_at` | `timestamptz` | yes | — | Set on `completed`/`failed`; duration = `finished_at − started_at` |

Constraints
```sql
CHECK (original_score  IS NULL OR original_score  BETWEEN 0 AND 100)
CHECK (optimized_score IS NULL OR optimized_score BETWEEN 0 AND 100)
-- a completed run always has its full result
CHECK (status <> 'completed' OR (snapshot_id IS NOT NULL AND optimized_title IS NOT NULL
       AND optimized_bullets IS NOT NULL AND optimized_description IS NOT NULL
       AND keywords IS NOT NULL AND issues IS NOT NULL
       AND original_score IS NOT NULL AND optimized_score IS NOT NULL))
-- a failed run always says why
CHECK (status <> 'failed' OR error_code IS NOT NULL)
-- finished_at is set exactly for terminal states
CHECK ((status IN ('completed','failed')) = (finished_at IS NOT NULL))
```

Indexes
- `INDEX runs_product_created_idx (product_id, created_at DESC, id DESC)` — product timeline (keyset), latest run per product, run count per product.
- `INDEX runs_snapshot_idx (snapshot_id)` — FK support (snapshot deletes via cascade) and "runs that used this snapshot".
- `UNIQUE INDEX runs_idempotency_key_uidx (idempotency_key) WHERE idempotency_key IS NOT NULL`.
- `INDEX runs_active_idx (updated_at) WHERE status IN ('queued','fetching','optimizing')` — reaper; partial, so it stays tiny.

*Why results live on `runs` instead of a separate 1:1 `run_results` table?* A run has exactly zero or one result, created in the same transition that completes it. A 1:1 table would add a join to every read and a second write per completion with no query that wants one without the other. Large text is stored out of line by Postgres (TOAST), so status polling stays cheap.

### 4.4 `provider_calls` — every external call a run makes

| Column | Type | Null | Default | Serves |
|---|---|---|---|---|
| `id` | `uuid` | no | app | PK |
| `run_id` | `uuid` | no | — | FK → `runs(id)` `ON DELETE CASCADE` |
| `operation` | `provider_operation` | no | — | `fetch_listing` / `generate` / `repair` |
| `provider` | `text` | no | — | `direct_html`, `scraper_html`, `anthropic`, `gemini`, … |
| `model` | `text` | yes | — | LLM model actually served (null for fetches) |
| `attempt` | `smallint` | no | — | 1-based attempt number for this operation+provider within the run (retries visible) |
| `status` | `provider_call_status` | no | — | |
| `error_code` | `text` | yes | — | e.g. `FETCH_BLOCKED`, `LLM_FAILED` |
| `http_status` | `smallint` | yes | — | Fetch diagnostics (200-with-CAPTCHA vs 503) |
| `input_tokens` | `integer` | yes | — | LLM usage (null for fetches) |
| `output_tokens` | `integer` | yes | — | includes thinking tokens (billed as output) |
| `cache_read_tokens` | `integer` | yes | — | prompt-cache reads |
| `cache_write_tokens` | `integer` | yes | — | prompt-cache writes |
| `cost_usd` | `numeric(12,6)` | yes | — | Computed at call time from the pricing catalog; null if the model is not priced |
| `started_at` | `timestamptz` | no | — | |
| `duration_ms` | `integer` | no | — | Latency |

Constraints & indexes
- `CHECK (attempt >= 1)`, `CHECK (duration_ms >= 0)`, token columns `>= 0`, `cost_usd >= 0`.
- `INDEX provider_calls_run_idx (run_id, started_at)` — run detail "call log".

*Why one table for fetches and LLM calls?* Both are "external call made by a run, with a cost and a latency"; one table gives a single ordered log per run and one place to sum cost. The LLM-only columns are nullable; a table per kind would duplicate 9 columns and complicate cost totals.

## 5. Access paths → SQL → index

| # | Use case | Query shape | Index |
|---|---|---|---|
| Q1 | Create run (tx) | `INSERT INTO products … ON CONFLICT (marketplace, asin) DO UPDATE SET last_run_at = now() RETURNING id;` then `INSERT INTO runs …` | `products (marketplace, asin)` unique |
| Q2 | Idempotent create | `SELECT … FROM runs WHERE idempotency_key = $1` (before tx); unique violation in tx → return existing | `runs_idempotency_key_uidx` |
| Q3 | Claim run | `UPDATE runs SET status='fetching', started_at=now(), updated_at=now() WHERE id=$1 AND status='queued' RETURNING *` | PK |
| Q4 | Cache lookup | `SELECT * FROM listing_snapshots WHERE product_id=$1 AND last_seen_at > now() - $ttl ORDER BY last_seen_at DESC LIMIT 1` | `snapshots_product_seen_idx` |
| Q5 | Store snapshot (tx) | `INSERT … ON CONFLICT (product_id, content_hash) DO UPDATE SET last_seen_at = now() RETURNING id;` `UPDATE products SET title=$t WHERE id=$p;` `UPDATE runs SET snapshot_id, status='optimizing', updated_at …` | unique `(product_id, content_hash)` |
| Q6 | Complete / fail run (tx) | `INSERT INTO provider_calls …;` `UPDATE runs SET status, result…, total_cost_usd, finished_at, updated_at WHERE id=$1 AND status IN ('fetching','optimizing')` | PK |
| Q7 | Poll run | `SELECT runs.*, snapshot.* FROM runs LEFT JOIN listing_snapshots … WHERE runs.id=$1` | PKs |
| Q8 | History list | `SELECT … FROM products WHERE ($q IS NULL OR (asin||' '||coalesce(title,'')) ILIKE '%'||$q||'%') AND (last_run_at, id) < ($cursor) ORDER BY last_run_at DESC, id DESC LIMIT 21` + `LATERAL (SELECT status, original_score, optimized_score FROM runs WHERE product_id = p.id ORDER BY created_at DESC LIMIT 1)` + `LATERAL (SELECT count(*) FROM runs WHERE product_id = p.id)` | `products_last_run_idx`, `products_search_trgm_idx`, `runs_product_created_idx` |
| Q9 | Product timeline | `SELECT … FROM runs WHERE product_id=$1 AND (created_at, id) < ($cursor) ORDER BY created_at DESC, id DESC LIMIT 21` (+ snapshot id to mark "listing changed" between neighbours) | `runs_product_created_idx` |
| Q10 | Run call log | `SELECT * FROM provider_calls WHERE run_id=$1 ORDER BY started_at` | `provider_calls_run_idx` |
| Q11 | Reaper | `UPDATE runs SET status='failed', error_code='RUN_TIMEOUT', error_message=…, finished_at=now(), updated_at=now() WHERE status IN ('queued','fetching','optimizing') AND updated_at < now() - $stale` | `runs_active_idx` |

All list endpoints use **keyset pagination** (`LIMIT n+1` to compute `nextCursor`), never `OFFSET`.

## 6. Transactions & concurrency

- **Run creation:** product upsert + run insert in one transaction.
- **Claim:** the conditional `UPDATE … WHERE status='queued'` is the lock; a second dispatcher gets 0 rows and stops.
- **State transitions** always include the expected current status in the `WHERE` clause (optimistic concurrency). If the reaper already failed a run, a late worker's completion affects 0 rows and is discarded (logged).
- **Snapshot upsert** is race-safe through the unique constraint.
- Isolation: Postgres default `READ COMMITTED` is sufficient because every invariant is enforced by unique constraints or conditional updates.

## 7. Data lifecycle & growth

| Table | Growth | Notes |
|---|---|---|
| `products` | one per distinct ASIN×marketplace | small |
| `listing_snapshots` | one per distinct content version | small; dedupe by hash |
| `runs` | one per optimization | ~2–10 KB/row (TOAST) → 1 M runs ≈ 5–10 GB |
| `provider_calls` | 2–4 per run | ~150 B/row |

Retention policy (future, not v1): keep runs indefinitely (they are the product's history); `provider_calls` older than 13 months can be aggregated and deleted. Partition `runs`/`provider_calls` by month only if they pass ~50 M rows.

## 8. Migrations

- Source of truth: `backend/src/db/schema.ts` (Drizzle). `pnpm db:generate` → SQL in `backend/src/db/migrations/` → **reviewed and committed**.
- Things Drizzle can't express cleanly (`CREATE EXTENSION pg_trgm`, the trigram expression index, multi-column CHECKs if needed) go into a hand-written SQL migration in the same folder (`drizzle-kit generate --custom`).
- Apply with `pnpm db:migrate` (drizzle migrator) against `DATABASE_MIGRATION_URL` (direct connection). Production: a Cloud Run job runs it before the new revision receives traffic.
- Forward-only. Breaking changes use **expand → migrate data → contract** across releases.
- Local: `docker compose up -d postgres && pnpm db:migrate`; tests use a separate database that is migrated once and truncated between test files.

## 9. Deliberately not included (and why)

| Not included | Reason | When it would be added |
|---|---|---|
| `users` / `workspaces` | No auth in v1 (PRD non-goal) | Accounts milestone: add tables + `products.workspace_id` |
| `prompts` table | Prompts are code, versioned in git; runs store `prompt_version` | If prompts become editable at runtime |
| `model_pricing` table | Prices live in a code catalog; each call stores its computed cost, so history is unaffected by price changes | If finance needs to edit prices without a deploy |
| `bullets` / `keywords` child tables | Always read/written as a unit; arrays/jsonb preserve order without joins | If we ever query individual keywords across runs at scale (then a `run_keywords` table) |
| Raw HTML storage | Size, no downstream use | Object storage if debugging requires |
| `updated_at` on immutable tables | Snapshots/provider calls are never updated except `last_seen_at` | — |
| Soft deletes | No delete feature in v1 | With accounts / data-retention requests |
| Separate `run_events` table | Status + timestamps on `runs` and the `provider_calls` log already describe the run's timeline | If SSE needs a replayable event stream |

## 10. Mapping to the brief

| Brief requirement | Where |
|---|---|
| Store every run with its ASIN | `runs.product_id → products.asin/marketplace` |
| Save fetched details | `listing_snapshots` (title, bullets, description) linked via `runs.snapshot_id` |
| Save optimized outputs | `runs.optimized_title/_bullets/_description`, `runs.keywords` |
| Timestamps | `created_at`, `started_at`, `finished_at`, snapshot `first_seen_at/last_seen_at`, call `started_at` |
| History per ASIN | Q8 + Q9 |
