# 0002 — Technology stack
- Status: Accepted (owner decision, 2026-12-17)
- Date: 2026-12-17

## Context
The brief suggests React + Node/Express + MySQL + Gemini/OpenAI. The owner wants a production product they will host themselves: frontend on **Vercel**, backend on **Google Cloud**, database on **Supabase**.

## Decision
| Layer | Choice |
|---|---|
| Language | TypeScript (strict) everywhere |
| Monorepo | **pnpm workspaces**: `frontend/`, `backend/`, `packages/shared/` |
| Frontend | **Next.js** (App Router, React) + Tailwind CSS + shadcn/ui (Radix) + TanStack Query |
| Backend | Node 22 + **Fastify 5** + `fastify-type-provider-zod` + **Zod** |
| Database | **PostgreSQL** (Supabase in prod; Docker Postgres locally) |
| DB access & migrations | **Drizzle ORM** + **drizzle-kit** (SQL migration files committed) on the `postgres` (postgres.js) driver |
| LLM | **Anthropic (default)** and **Gemini**, behind one `LlmProvider` port; more providers added as adapters |
| Hosting | Vercel (frontend) · Cloud Run (backend container) · Supabase Postgres · Secret Manager for keys |

**Why Fastify over Express:** first-class schema validation via a Zod type provider (request *and* response typed from one schema), pino logging built in, encapsulated plugin system that maps cleanly to our modules, `app.inject()` for fast HTTP tests without a network socket, and better throughput. Express would need several add-ons for the same.

**Why Drizzle:** schema in TypeScript gives typed queries; `drizzle-kit generate` emits plain, reviewable SQL migration files (good for review and for the walkthrough); it adds no runtime layer to speak of.

**Why pnpm:** strict dependency isolation, fast installs, first-class workspace support on Vercel.

## Deviations from the brief (accepted knowingly)
- **PostgreSQL instead of MySQL.** Brief lists MySQL. Owner chose Postgres + Supabase. Mitigation: plain-SQL migrations, no Postgres-only features that would be hard to port except `text[]`/`jsonb`/partial indexes, and the README states the choice and the reason.
- **Next.js instead of a plain React SPA.** Next.js *is* React; satisfies the brief.

## Consequences
- Supabase connection pooler (transaction mode, port 6543) does not support prepared statements → the app uses `prepare: false`; migrations use the direct connection (port 5432).
- Cloud Run throttles CPU outside requests by default → background run execution needs a decision (see architecture doc, ADR-0003).
