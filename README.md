# ListingLift: AI Amazon Listing Optimizer

Enter an ASIN (or paste an Amazon product link). ListingLift fetches the live listing, rewrites the title, bullet points and description with an LLM within Amazon's style rules, suggests 3–5 keywords, and shows the result **side by side** with the original. It scores both versions on the same rubric and saves every run to **per-ASIN history**.

| | |
|---|---|
| Frontend | Next.js 16 (App Router), Tailwind 4, TanStack Query (deploys to Vercel) |
| Backend | Node 22, Fastify 5 + Zod (deploys to Google Cloud Run) |
| Database | PostgreSQL (Supabase-compatible), Drizzle ORM with committed SQL migrations |
| AI | Anthropic Claude (default, `claude-opus-5-5`) or Google Gemini, behind one provider interface |
| Amazon data | Direct HTML fetch → scraping-API fallback, behind one listing-source interface |

## Features
- **ASIN or URL input** with live validation; a pasted `amazon.de/...` link selects the marketplace automatically (US, IN, UK, DE, CA, AE).
- **Optimization**: a keyword-rich title, 5 benefit-first bullets, a persuasive and compliant description, and 3–5 new keywords, each with a "why" rationale.
- **Side-by-side comparison** with a word-level diff toggle, character budgets (including the ~80-char mobile cut on titles), copy buttons, "Copy all" and JSON export.
- **Quality and compliance**: a validator checks Amazon's rules (length limits, banned characters, prohibited claims such as "best seller", "#1", guarantees and medical claims). It also flags numbers that are not in the original (to prevent hallucinated specs) and drives one automatic repair round.
- **Score 0–100** for the original and the optimized version on the same rubric, with a breakdown.
- **History**: searchable product list; each product has a timeline of runs, a score trend, and a "listing changed on Amazon" badge when the source content changed between runs.
- **Production concerns**:
  - async runs with live progress;
  - idempotent create (`Idempotency-Key`);
  - snapshot cache (6 h TTL, content-hashed);
  - stale-run reaper;
  - rate limiting;
  - a typed error envelope with stable codes;
  - per-call **cost tracking** (tokens and USD) for every LLM and scraping call.

## Assignment requirements: where each one lives
| Requirement (SalesDuo brief) | Where |
|---|---|
| React frontend | `frontend/`: Next.js 16 is React 19 with routing and SSR on top |
| Node.js backend (controllers / services / queries) | `backend/`: routes in `src/api/routes`, services in `src/modules/*`, queries in `src/db/repositories` |
| ASIN input + live fetch of title, bullets, description | `frontend/src/components/asin-form.tsx` → `POST /v1/runs` → `backend/src/modules/listing-source/` (Cheerio parser, browser headers, robot-check detection, fallback chain) |
| AI output: improved title, bullets, compliant description, 3–5 keywords | `backend/src/modules/optimizer/`: structured JSON output, Zod parsing, Amazon rule validator, one repair round |
| Side-by-side comparison UI | `frontend/src/components/run-view.tsx`, `compare.tsx` |
| Database persistence with timestamps + per-ASIN history view | Schema `backend/src/db/schema.ts`, SQL migrations in `backend/drizzle/`, UI at `/history` and `/history/[productId]` |
| `.env.example`, no secrets committed | `backend/.env.example`, `frontend/.env.example`, `deploy/.env.deploy.example` |
| README: setup, data fetching, exact prompts and reasoning | This file, plus [`docs/PROMPTS.md`](docs/PROMPTS.md), the exact prompts generated from code |
| Hosted app | Backend: `deploy/` (VM or Cloud Run) · frontend: Vercel |
| 5–10 min walkthrough video | Generated with `scripts/demo/` (architecture → live demo → code deep-dive) |

**Database: PostgreSQL instead of MySQL.** The brief names MySQL. The owner chose PostgreSQL ([ADR-0002](docs/decisions/0002-tech-stack.md)) to host on Supabase, and because the design relies on partial unique indexes (idempotency), `jsonb` and trigram search. The schema is standard relational SQL with committed migration scripts, so the same 4 tables map to MySQL directly.

## Repository layout
```
packages/shared   Zod contracts shared by API and UI (types, limits, error codes)
backend/          Fastify API: modules/listing-source, modules/optimizer, modules/runs, db/
frontend/         Next.js app: app/ (routes), components/, lib/ (API client)
docs/             research, PRD, architecture, DB design, module designs, ADRs, handover
```
Start with [`docs/HANDOVER.md`](docs/HANDOVER.md), then [`docs/design/00-architecture.md`](docs/design/00-architecture.md). How the project was directed with an AI coding agent, including the owner's actual prompts, is in [`docs/process/AI-ASSISTED-DEVELOPMENT.md`](docs/process/AI-ASSISTED-DEVELOPMENT.md).

## Local setup
Prerequisites: Node 22+, pnpm (`corepack enable`), Docker (for Postgres) or any Postgres 15+.

```bash
pnpm install
```

```bash
docker compose up -d        # Postgres 17 on :5432 (creates listinglift and listinglift_test)
```

```bash
cp backend/.env.example backend/.env    # set ANTHROPIC_API_KEY (or LLM_PROVIDER=gemini + GEMINI_API_KEY)
```

```bash
cp frontend/.env.example frontend/.env.local
```

```bash
pnpm --filter @listinglift/backend db:migrate
```

```bash
pnpm dev                    # API on http://localhost:8080, UI on http://localhost:3000
```

No API key yet? `pnpm --filter @listinglift/backend seed:demo` stores one complete run. It goes through the real pipeline, using a saved Amazon page and canned model output, so you can explore the UI.

### Tests
```bash
pnpm test                   # shared + backend unit/integration (needs Postgres) + frontend unit
```
The default suite makes **no live Amazon or LLM calls**: fakes sit behind the ports, and real Amazon pages are saved as fixtures. `pnpm --filter @listinglift/backend smoke:fetch B0D1XD1ZV3` runs a live fetch on purpose.

### Key environment variables (backend)
| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | Postgres URL (Supabase: use the pooler URL; prepared statements are disabled) |
| `LLM_PROVIDER` / `LLM_MODEL` | `anthropic` / `claude-opus-5-5` | Provider and model; `gemini` uses `gemini-2.5-pro` |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | — | Key for the selected provider |
| `LISTING_SOURCES` | `direct_html` | Ordered fallback chain, e.g. `direct_html,scraper_html` |
| `SCRAPER_API_KEY` | — | Needed when `scraper_html` is in the chain |
| `CORS_ORIGINS` | `http://localhost:3000` | Allowed browser origins (your Vercel URL in prod) |

All variables are documented in [`backend/.env.example`](backend/.env.example).

## Data-fetching approach
How established tools get Amazon data (Helium 10, Jungle Scout, Keepa, data vendors, PA-API/Creators API, SP-API) is covered in [`docs/research/02-amazon-data-acquisition.md`](docs/research/02-amazon-data-acquisition.md); the decision is [ADR-0004](docs/decisions/0004-amazon-data-acquisition.md).

- **The official APIs don't fit.** PA-API needs an approved Associates account with sales, and SP-API Catalog Items only returns full copy for the seller's own catalog. Neither works for arbitrary ASINs.
- **We read the public product page.** It is fetched through a `ListingSource` port: an `HtmlFetcher` transport plus one shared parser.
- **The parser uses selector cascades.** Each field has an ordered list of selectors (e.g. title: `#productTitle` → `#title` → `#btAsinTitle`) that survive layout variants (books, A+-only pages). The parser normalizes whitespace and entities and returns warnings such as `DESCRIPTION_MISSING`.
- **Pages are classified before parsing.** HTTP 404 means product not found. A robot-check page (Amazon returns these with HTTP 200 to datacenter IPs) is `FETCH_BLOCKED`, and a missing title is `PARSE_FAILED`. Each class maps to a stable error code and a user hint.
- **Sources run as a fallback chain.** `direct_html` (free) is tried first and falls back to `scraper_html` (ScraperAPI with residential IPs and geo-targeting) on block or failure. Every attempt is recorded with its cost. **Production on Cloud Run should list `scraper_html`**, because datacenter IPs are often blocked.
- **Snapshots are content-hashed** (sha256) and reused for 6 h unless "Re-fetch" is ticked. Comparing hashes between runs gives the "listing changed" signal in history.

## Prompt engineering
**The exact prompts** (system, user and repair, rendered on a real listing) are in [`docs/PROMPTS.md`](docs/PROMPTS.md). That file is generated from the code, and a test fails if it is out of date. The full rationale is in [`docs/design/04-optimizer.md`](docs/design/04-optimizer.md), and the prompt source is in [`backend/src/modules/optimizer/prompts/v1.ts`](backend/src/modules/optimizer/prompts/v1.ts) (version `optimize-v1`, stored on every run).

- **Role and goal.** The model is a senior Amazon copywriter and marketplace-SEO specialist, so it optimizes for ranking, conversion *and* compliance together.
- **One source of rules.** The rules section of the prompt is generated from the validator's rule table, so the instructions and the checks cannot drift apart.
- **Grounding is the strongest instruction.** The model may use only facts present in the source listing and must never invent specs, numbers, certifications or claims. A fact-drift check backs this up by flagging numbers that appear in the output but not in the input.
- **A method, not a template.** The prompt sets an order of work: identify the product type → title formula (brand, model, key features, use case; front-loaded for the 80-char mobile view) → benefit-first bullets with a short label → a description that complements the bullets → long-tail keywords *not already* in the copy. This gives consistent structure without making the wording formulaic.
- **Prompt-injection defence.** The listing is third-party text. It is sent as JSON inside `<listing>` tags with an instruction to treat anything inside as data.
- **Structured output.** We use provider-native JSON schema output (Anthropic `output_config.format`, Gemini `responseJsonSchema`), then strict Zod validation and the Amazon rule validator. If a rule fails, **one repair turn** lists the exact problems and asks for only those to change. The better candidate is kept, which keeps cost and latency bounded.
- **Explainability.** A `rationale` for each field and a `changeSummary` show the user *why* something changed.
- **Caching and cost.** The system prompt is stable and all run data goes in the user turn, so the prompt can be cached. Effort defaults to `medium` (configurable), and every call's tokens and USD are stored.

## Deployment
**One command** (after `gcloud auth login` and filling `deploy/.env.deploy` from [`deploy/.env.deploy.example`](deploy/.env.deploy.example)):
```bash
pnpm deploy:backend
```
It enables the APIs, stores keys in Secret Manager, builds the image with Cloud Build (no local Docker needed), runs migrations as a Cloud Run Job, deploys the service, and checks `/ready`. Run it with `DRY_RUN=1` to print the commands first. Then deploy the frontend:
```bash
NEXT_PUBLIC_API_BASE_URL=https://<your-run-url> pnpm deploy:frontend
```
Details and manual steps are in [`docs/process/DEPLOY.md`](docs/process/DEPLOY.md): the backend image (`backend/Dockerfile`) on Cloud Run with `--no-cpu-throttling`, migrations as a Cloud Run Job, secrets in Secret Manager, the frontend on Vercel, and the database on Supabase.

## Demo video
`scripts/demo/` produces the ~8 min narrated walkthrough in the brief's three segments: architecture (~1.5 min), live demo (~2.5 min), and a code and prompt deep-dive (~4 min) that shows the real source files. It uses local neural TTS (Kokoro), a Playwright recording timed to the narration with subtitles, and an ffmpeg mux. Narration and scenes are in `scripts/demo/script.json`. With the app running against a working LLM key:
```bash
scripts/demo/build-video.sh kokoro-v1.0.int8.onnx voices-v1.0.bin listinglift-demo.mp4
```
The model files come from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0). Setting `DEMO_RUN_ID=<run id>` replays an existing run instead of starting a live one; the video is then watermarked "PREVIEW · demo data".

## API
| Method | Path | |
|---|---|---|
| `POST` | `/v1/runs` | Start an optimization `{input, marketplace?, forceRefresh?}`. Returns 202 with the run (supports `Idempotency-Key`) |
| `GET` | `/v1/runs/:id` | Run status, original snapshot, result, issues, score, provider calls with cost |
| `POST` | `/v1/runs/:id/retry` | Retry a failed run |
| `GET` | `/v1/products?query=&cursor=` | History: products with their latest run (keyset pagination) |
| `GET` | `/v1/products/:id`, `/v1/products/:id/runs` | Product detail and run timeline |
| `GET` | `/health`, `/ready`, `/v1/meta` | Liveness, DB readiness, UI configuration |
