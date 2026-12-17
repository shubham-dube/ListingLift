# Engineering Standards

Applies to every file, module and agent working in this repo. When a rule needs to change, change it here in the same commit.

## 1. Repository layout (target)

```
/
├── CLAUDE.md                  # entry point for AI agents → links here
├── README.md                  # setup, data-fetching approach, prompt design (brief requirement)
├── .env.example               # every env var, documented, no real values
├── docker-compose.yml         # local Postgres (+ optional full stack)
├── package.json / pnpm-workspace.yaml  # pnpm workspaces root; shared scripts
├── packages/
│   └── shared/                # Zod schemas + TS types shared by FE/BE (API contracts, domain enums)
├── backend/
│   ├── src/
│   │   ├── app.ts             # Fastify app factory (no listen) — testable via app.inject()
│   │   ├── server.ts          # process entry: config → container → listen, graceful shutdown
│   │   ├── config/            # env parsing & validation (fail fast at boot)
│   │   ├── container.ts       # composition root: wires providers, repos, services
│   │   ├── api/
│   │   │   ├── routes/        # route tables only
│   │   │   ├── controllers/   # HTTP ↔ service translation, no business logic
│   │   │   ├── middleware/    # request-id, error handler, rate limit, validation
│   │   │   └── schemas/       # request/response validation (re-exports from shared)
│   │   ├── modules/           # feature modules, each self-contained
│   │   │   ├── listing-source/   # ports + providers (direct-html, proxy-api) + parser + selectors
│   │   │   ├── optimizer/        # LlmProvider port + adapters, prompts/, validator, scorer
│   │   │   ├── runs/             # run orchestration service, job runner, events (SSE)
│   │   │   └── history/          # read models for history views
│   │   ├── db/
│   │   │   ├── client.ts      # postgres.js + Drizzle instance
│   │   │   ├── schema.ts      # Drizzle table definitions (source for migrations)
│   │   │   ├── migrations/    # drizzle-kit generated SQL, committed, forward-only
│   │   │   └── repositories/  # all SQL lives here
│   │   ├── lib/               # logger, errors, retry, http client, hashing — no domain logic
│   │   └── types/
│   └── test/
│       ├── unit/  integration/  fixtures/
├── frontend/                  # Next.js (App Router)
│   └── src/
│       ├── app/               # routes + layouts only (thin; compose features)
│       ├── features/          # feature folders: optimize/, history/, compare/ (components+hooks+api)
│       ├── components/ui/     # design-system primitives (Button, Card, Badge…)
│       ├── lib/               # api client, formatting, diff utils
│       └── styles/
└── docs/
    ├── HANDOVER.md  CHANGELOG.md
    ├── research/  product/  design/  decisions/  process/
```

Rule of thumb: **group by feature, layer inside the feature**. A module exposes a small `index.ts` public API; other modules import only from that.

## 2. Architecture rules (backend)

- Dependency direction: `api → services → ports ← adapters`; `repositories` are the only code that touches SQL. Controllers never import repositories.
- External systems (Amazon, LLMs, Postgres) sit behind interfaces (ports). New provider = new adapter + one line in `container.ts` (pluggable).
- Composition root (`container.ts`) is the only place that `new`s concrete classes. Everything else gets dependencies via constructor/factory params.
- Every outbound call has a timeout, bounded retries with backoff+jitter (only for retryable errors), and a typed error.
- Errors: one `AppError` hierarchy with stable `code`, HTTP status, `isRetryable`, safe user message. The error middleware maps them; unknown errors → 500 with request id, never leaking stack traces.
- Config: read `process.env` only in `config/`; validate with Zod at boot; export a typed frozen object.
- Validation at the edge: every request body/query/param parsed with Zod schemas from `packages/shared`.
- Logging: pino, JSON in prod / pretty in dev; always include `requestId`/`runId`; never log secrets or full LLM keys; log LLM prompts only at debug level.
- DB: migrations are the source of truth; `timestamptz` everywhere (UTC); explicit indexes for every query path; transactions for multi-table writes.

## 3. Frontend rules

- Next.js App Router: Server Components by default; `"use client"` only where interactivity is needed. Server state on the client in TanStack Query only; UI state local or in a small context. No global store unless needed.
- API calls only through `lib/api` client typed with shared schemas.
- Components: presentational vs. container split; primitives in `components/ui`; no business logic in pages.
- Accessibility: semantic HTML, keyboard reachable, visible focus, colour contrast AA, `aria-live` for run progress.
- Every async view has loading, empty, error and success states designed.

## 4. Code style

- TypeScript `strict: true`; no `any` (use `unknown` + narrowing). ESLint + Prettier enforced.
- Naming: files `kebab-case.ts`, React components `PascalCase.tsx`, types `PascalCase`, constants `SCREAMING_SNAKE`.
- Small functions, early returns, no dead code, no commented-out code. Comments explain *why*, not *what*.
- Pure functions for parser, validator, scorer, diff — easy to unit test.

## 5. Testing

- Unit: pure logic (parser on fixtures, validator rules, scorer, prompt builder, error mapping).
- Integration: API routes via Fastify `app.inject()` against a real Postgres (docker compose `postgres-test`), LLM + Amazon mocked at the port.
- Contract: LLM adapters tested with recorded responses.
- E2E smoke: Playwright — enter ASIN → see comparison → open history (mocked upstreams in CI).
- Tests are deterministic: no live Amazon/LLM calls in the default suite. Live checks are opt-in scripts (`npm run smoke:live`).

## 6. AI/prompt rules

- Prompts live in `backend/src/modules/optimizer/prompts/` as versioned files (`v1.ts`, …). Changing a prompt = new version; runs store the version.
- Source listing text is passed as delimited data and the prompt says to treat it as data (prompt-injection defense).
- Model output is untrusted: schema-validate, compliance-validate, escape when rendering.

## 7. Security checklist

Helmet · CORS allow-list from env · rate limiting · body size limits · Zod validation · parameterized SQL only · secrets only via env · dependency audit in CI · no PII stored.
