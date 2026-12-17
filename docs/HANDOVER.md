# HANDOVER — current state of the project

> Update this file at the end of every work unit. It is the first thing to read when resuming.

**Last updated:** 2026-12-17 · **Phase:** 4 — DB design (written, **awaiting owner approval**)

## Where we are
| Phase | Status | Doc |
|---|---|---|
| 1 Research | ✅ done | `docs/research/01-problem-research.md` |
| 2 Scope + PRD | ✅ scope approved · PRD drafted | `docs/product/01-scope-proposal.md`, `docs/product/02-PRD.md` |
| 3 Architecture | 📝 drafted, awaiting approval | `docs/design/00-architecture.md`, ADR-0003 |
| 4 DB design | 📝 drafted, awaiting approval | `docs/design/01-database.md` |
| 5 Modules | ⏳ not started | — |

Owner decisions so far (ADR-0002): Next.js (Vercel) · Fastify + Zod (Cloud Run) · PostgreSQL on Supabase + Drizzle migrations · Anthropic default, Gemini second · pnpm monorepo · cost tracking per external call.

No application code yet (by design: DB design must be approved first).

## Next step
1. Owner reviews PRD, architecture, DB design (and ADR-0003 execution model).
2. On approval: **M1 Foundations** — design note `docs/design/02-backend-foundation.md`, then monorepo scaffold (pnpm, TS, lint, Vitest), `packages/shared`, backend skeleton (config, logger, errors, Fastify app, health), Drizzle schema + first migration, docker-compose Postgres, integration test harness.
3. Then M2 listing source → M3 optimizer → M4 runs API → M5 UI design → UI build → M6 deploy.

## Open questions for owner
- Proxy scraping vendor for production (proposal: ScraperAPI) and its key — Amazon serves CAPTCHA to datacenter IPs.
- Default Anthropic model (proposal `claude-opus-5-5`; cheaper: `claude-sonnet-5-5`, `claude-haiku-5-5`).

## Environment notes
- Repo-local git config author: Shubham Dubey <itzshubhamofficial@gmail.com>; commit signing disabled locally; no AI co-author trailers.
- Cloud dev container: `www.amazon.com` is allowed; `api.anthropic.com` will need allowing when testing the Anthropic adapter live (Gemini is under `*.googleapis.com`, already allowed).
- Plain HTTP fetch of Amazon from the container returns a CAPTCHA page (HTTP 200, `validateCaptcha`).
- Node 22, Docker available. pnpm via `corepack enable`.

## Known risks
See `docs/research/01-problem-research.md` §3 and PRD §11.
