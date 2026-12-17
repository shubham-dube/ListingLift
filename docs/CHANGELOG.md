# Changelog

Format: newest first. One line per meaningful change, grouped by date.

## 2026-12-17
- feat(demo): video follows the brief's three segments (architecture → live demo → code walkthrough), with real code rendered on screen; narration cache invalidates on text change
- docs: `docs/PROMPTS.md` (exact prompts, generated, drift-tested), README requirement map, `docs/process/AI-ASSISTED-DEVELOPMENT.md` (owner's prompts and templates)
- build(deploy): `deploy/deploy-vm.sh` deploys the API to the shared e2-micro VM (memory-capped, behind the existing Caddy); first live end-to-end run completed (score 51 → 99, $0.084)
- feat(demo): narrated demo video pipeline (local Kokoro TTS, Playwright recording timed to narration with subtitles, slides, ffmpeg mux); replay mode is watermarked as preview
- build(deploy): `pnpm deploy:backend` one-command Cloud Run deploy (idempotent, dry-run mode) and `pnpm deploy:frontend` for Vercel
- fix(config): blank `.env` values (as in `.env.example`) are treated as unset, so the API and migrator start from a copied example file
- docs(process): live test report; LLM run blocked (no key in session, Amazon CAPTCHA)
- build(backend): Dockerfile for Cloud Run (migrations run as a job from the same image); deploy guide `docs/process/DEPLOY.md`; full README (setup, data fetching, prompt engineering, API)
- feat(frontend): Next.js UI with ASIN/URL input, live run stepper, score rings and breakdown, word-diff side-by-side comparison, character budgets, rationale, compliance checks, keywords, copy/export, retry, provider call log; history list with search and per-product timeline with score trend and "listing changed" badges; light/dark theme
- feat(backend): `seed:demo` script runs the real pipeline on a saved Amazon page with canned model output
- fix(fetcher): real 404 pages classified as PRODUCT_NOT_FOUND; live Amazon page fixtures
- feat(api): run orchestration (claim, snapshot cache, optimize, complete/fail), in-process dispatcher, stale-run reaper, idempotency, history read models, rate limits
- feat(ai): Anthropic (default) and Gemini providers, prompt v1, Amazon rule validator, fact-drift check, single repair round, scorer v1, pricing catalog and per-call cost tracking
- feat(backend): pnpm monorepo, shared Zod contracts, Fastify app, Drizzle schema and migrations (incl. trigram search index), listing source with selector cascades and direct/ScraperAPI fallback chain
- docs(research): Amazon data acquisition research; ADR-0004
- docs(design): database design — 4 tables (products, listing_snapshots, runs, provider_calls), constraints, indexes per access path
- docs(design): system architecture; ADR-0003 run execution model on Cloud Run
- docs(product): PRD v1
- docs(decisions): ADR-0002 tech stack (Next.js, Fastify, Postgres/Supabase, Drizzle, Anthropic + Gemini)
- docs: research on the problem, Amazon copy rules, fetching strategies, AI integration (`docs/research/01-problem-research.md`)
- docs: scope proposal with P0/P1/P2 features
- docs: workflow, engineering standards, ADR process, handover
