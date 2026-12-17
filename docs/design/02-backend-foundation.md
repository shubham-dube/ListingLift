# 02 — Backend Foundation (M1)

> Status: Implemented · 2026-12-17 · Implements architecture §3, §7–§9

## Scope
Monorepo tooling, shared contracts package, backend skeleton (config, logging, errors, DB, Fastify app, health), Drizzle schema + first migration, test harness.

## Decisions
| Topic | Choice | Why |
|---|---|---|
| Workspace | pnpm workspaces: `packages/shared`, `backend`, `frontend` | ADR-0002 |
| Shared package | Ships **TypeScript source** (`exports: ./src/index.ts`); backend bundles it with `tsup`, Next.js uses `transpilePackages` | No separate build step, one source of truth |
| Zod | v4; JSON Schema for LLM structured output via `z.toJSONSchema` | One schema → runtime validation, API types, LLM contract |
| Config | `config/env.ts` Zod-parses `process.env` once at boot; fails fast with a readable list of problems | 12-factor, no `process.env` elsewhere |
| Errors | `AppError(code, message, {status, retryable, details})`; codes from shared `ErrorCode` | Stable error contract FE↔BE |
| Logger | Fastify's pino; `pino-pretty` in dev; redact `authorization`, `*.apiKey`, `*.api_key` | |
| IDs | UUIDv7 via `uuid` package, generated in app | Time-ordered, index-friendly |
| DB | `postgres` (postgres.js) + Drizzle; `prepare: false` (Supabase transaction pooler); pool max from env | |
| Migrations | `drizzle-kit generate` → `backend/drizzle/*.sql`, applied by `pnpm db:migrate` (drizzle migrator) | Reviewable SQL |
| App factory | `buildApp(deps)` returns Fastify instance without listening; `server.ts` wires real deps | Tests use `app.inject()` with fakes |
| Tests | Vitest; unit tests are pure; integration tests use `DATABASE_URL_TEST` (local Postgres), migrate once, truncate between tests | |

## Interfaces
```ts
// container.ts
interface Deps { config: Config; db: Db; clock: Clock; ids: IdGenerator;
  listingSource: ListingSource; llm: LlmProvider; logger: Logger }
```

## Test plan
- config: valid env parses; missing required vars produce a readable error.
- errors: AppError → envelope mapping; unknown error → 500 `INTERNAL` without leaking details.
- health: `/health` 200; `/ready` 200 when DB reachable, 503 otherwise.
- migration applies cleanly on an empty database.
