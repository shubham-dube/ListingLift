# 01 — Scope Proposal (what we will build)

> Status: **Awaiting sign-off** · Phase 1 → feeds PRD (Phase 2)
> Based on: `docs/research/01-problem-research.md`

Product working name: **ListingLift** — *AI Amazon Listing Optimizer* (rename freely).

Priorities: **P0** = required by the brief, ships first. **P1** = product-grade differentiators, ship next. **P2** = designed-for (seams in code/schema now), built later.

## 1. Feature scope

### F1 — ASIN input & live fetch
| # | Feature | Pri |
|---|---|---|
| F1.1 | ASIN input with validation (format, auto-uppercase, extract ASIN from a pasted Amazon URL) | P0 |
| F1.2 | Backend fetch of title, bullets, description from the Amazon page (Cheerio, browser-like headers, timeouts, retries) | P0 |
| F1.3 | Typed errors: `INVALID_ASIN`, `NOT_FOUND`, `BLOCKED`, `PARSE_FAILED`, `TIMEOUT`, `UPSTREAM_ERROR` with friendly UI messages | P0 |
| F1.4 | Selector cascade + normalizer, fixture-tested | P0 |
| F1.5 | Marketplace selector (.com default, .in, .co.uk, .de …) | P1 |
| F1.6 | Pluggable source chain: direct → proxy API fallback (env-enabled) | P1 |
| F1.7 | Snapshot cache with TTL + "force refresh" | P1 |
| F1.8 | Extra context: brand, category breadcrumb, main image, price/rating (display only, enriches prompt) | P1 |
| F1.9 | SP-API Catalog provider | P2 |

### F2 — AI optimization
| # | Feature | Pri |
|---|---|---|
| F2.1 | Provider-agnostic LLM layer; Gemini + OpenAI adapters, chosen by env | P0 |
| F2.2 | Structured JSON output (native schema mode) + Zod validation | P0 |
| F2.3 | Output: title, 5 bullets, description, 3–5 keywords (+ short rationale each) | P0 |
| F2.4 | Deterministic **compliance validator** (length, banned chars, word repetition, banned phrases, emojis) | P0 |
| F2.5 | One automatic repair retry feeding validator errors back to the model | P1 |
| F2.6 | Fact-drift check (numbers/units not in source are flagged) | P1 |
| F2.7 | **Listing score** 0–100 (original vs optimized) with breakdown | P1 |
| F2.8 | Versioned prompts (`prompt_version` stored with each run) | P0 |
| F2.9 | User options: tone, target keywords to include, title length target | P2 |
| F2.10 | Regenerate a single field | P2 |

### F3 — Comparison UI
| # | Feature | Pri |
|---|---|---|
| F3.1 | Side-by-side Original vs Optimized for title, bullets, description, keywords; responsive (stacks on mobile) | P0 |
| F3.2 | Progress stepper while running (Fetching → Optimizing → Validating → Saved) | P0 |
| F3.3 | Character counters vs limits + compliance badges | P1 |
| F3.4 | Word-level diff highlight toggle | P1 |
| F3.5 | Copy per field / copy all; export JSON/CSV | P1 |
| F3.6 | Rationale tooltips + change summary | P1 |
| F3.7 | Dark/light theme, keyboard shortcuts (`/` focus input, `⌘↵` run) | P1 |

### F4 — Persistence & history
| # | Feature | Pri |
|---|---|---|
| F4.1 | MySQL schema with migrations: listings, snapshots, runs, outputs; timestamps everywhere | P0 |
| F4.2 | Every run stored with ASIN, snapshot, outputs, model, prompt version, tokens, latency, status | P0 |
| F4.3 | History: ASIN list → per-ASIN timeline → run detail | P0 |
| F4.4 | Compare any two runs of an ASIN; score trend sparkline | P1 |
| F4.5 | Detect & badge "live listing changed since last run" (snapshot hash) | P1 |
| F4.6 | Search/filter/paginate history (cursor pagination) | P1 |
| F4.7 | Workspaces + auth (schema seam now) | P2 |

### F5 — Platform / non-functional
| # | Feature | Pri |
|---|---|---|
| F5.1 | Async run pipeline: `POST /runs` → 202 + run id; progress via SSE (polling fallback) | P0 |
| F5.2 | Config via env (validated at boot), `.env.example` | P0 |
| F5.3 | Security: Helmet, CORS allow-list, rate limiting, input validation, parameterized SQL | P0 |
| F5.4 | Structured logging with request/run IDs; `/health`, `/ready` | P0 |
| F5.5 | Tests: unit (parser, validator, services), integration (API + MySQL), e2e smoke (Playwright) | P0 |
| F5.6 | Docker Compose for local (MySQL + backend + frontend); Dockerfile for backend | P0 |
| F5.7 | CI (GitHub Actions): lint, typecheck, test | P1 |
| F5.8 | OpenAPI spec for the API | P1 |
| F5.9 | Durable queue (BullMQ/Redis) behind the same job interface | P2 |

## 2. Proposed tech stack (to confirm)

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | Shared types/schemas, safer refactors |
| Repo | npm workspaces monorepo: `frontend/`, `backend/`, `packages/shared/` | Brief requires `/frontend` + `/backend`; shared Zod schemas & API types |
| Frontend | React 18 + Vite, Tailwind CSS, TanStack Query, React Router, Radix primitives, Framer Motion (light) | Fast, accessible, polished UI |
| Backend | Node 22 + Express 5, Zod, pino, Cheerio, undici | Brief requires Node/Express |
| DB access | `mysql2` + **Kysely** (type-safe query builder) + Kysely migrations; raw `schema.sql` exported too | Typed queries without ORM magic; easy to explain in the video |
| Database | MySQL 8 | Brief |
| LLM | Gemini (default) / OpenAI via adapters | Brief |
| Tests | Vitest, Supertest, Testcontainers-or-compose MySQL, Playwright | Standard, fast |
| Hosting | Frontend: Vercel · Backend: Render or Railway (Docker) · MySQL: Railway or Aiven | Free/cheap tiers that meet the brief |

## 3. Architecture at a glance

```
React (Vite)  ──HTTP/SSE──▶  Express API ──▶ RunService (orchestrator)
                                              ├─▶ ListingSource chain (Direct HTML → Proxy API)  ──▶ Amazon
                                              ├─▶ Optimizer (LlmProvider: Gemini | OpenAI) + Validator + Scorer
                                              └─▶ Repositories (Kysely) ──▶ MySQL
```
Layering in backend: `routes → controllers → services → (providers | repositories)`; dependencies injected via a small container so every external boundary is mockable.

## 4. Decisions needed from you
1. Approve / trim the P0 · P1 · P2 split.
2. Confirm stack (TypeScript, Kysely, Tailwind, monorepo).
3. LLM provider to default to (Gemini or OpenAI) — you'll supply the key.
4. Hosting targets (Vercel + Render/Railway + managed MySQL?).
5. Product name.
