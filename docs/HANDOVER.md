# HANDOVER: current state of the project

> Update this file at the end of every work unit. It is the first thing to read when resuming.

**Last updated:** 2026-12-17 · **Phase:** M1–M6 built end to end; **awaiting owner review, live key test and deploy**

## Where we are
| Unit | Status | Doc |
|---|---|---|
| Research, scope, PRD | ✅ | `docs/research/*`, `docs/product/*` |
| Architecture, DB design | ✅ approved | `docs/design/00-architecture.md`, `01-database.md`, ADR-0003/0004 |
| M1 Foundations (monorepo, shared, schema, migrations) | ✅ | `docs/design/02-backend-foundation.md` |
| M2 Listing source (parser, fetchers, chain) | ✅ verified live against real Amazon pages | `docs/design/03-listing-source.md` |
| M3 Optimizer (Anthropic/Gemini, validator, scorer, cost) | ✅ unit-tested; live LLM call **not yet run** (needs key) | `docs/design/04-optimizer.md` |
| M4 Runs API (orchestration, history, reaper) | ✅ integration-tested | `docs/design/00-architecture.md` |
| M5 UI (Next.js) | ✅ built and screenshot-verified against seeded data | `docs/design/05-ui.md` |
| M6 Ship (Dockerfile, README, deploy guide) | ✅ written; image layout verified (no Docker daemon in sandbox) | `README.md`, `docs/process/DEPLOY.md` |
| One-command deploy | ✅ `pnpm deploy:backend` (Cloud Build → Secret Manager → migrate job → Cloud Run → /ready) and `pnpm deploy:frontend` (Vercel); shellchecked and dry-run tested; **not run against a real GCP project** (no credentials in sandbox) | `deploy/` |
| Demo video pipeline | ✅ Kokoro TTS narration (7.8 min, brief's 3 segments incl. code walkthrough) + timed Playwright recording + ffmpeg; a **preview** (watermarked, seeded data) was produced; the final needs a live run | `scripts/demo/` |

Tests: shared 3 · backend unit 27 + integration 11 · frontend 5. All green. `next build` clean.

## How to resume / run locally
See README "Local setup". In the cloud sandbox Postgres runs on :5432 (trust auth), and the databases are `listinglift` and `listinglift_test`. Node `fetch` there needs `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` to reach the internet. `seed:demo` creates a full run without any key.

## Live deployment
- API: `https://listinglift.34.58.92.9.sslip.io` on the shared `orvyn-api` VM (`/opt/listinglift`). Redeploy with `bash deploy/deploy-vm.sh`; see `docs/process/DEPLOY.md`.
- **The API has no authentication**: anyone with the URL can start runs that spend Anthropic and ScraperAPI credit (only a per-IP rate limit applies).
- Next: deploy the frontend to Vercel, then set `CORS_ORIGINS` and redeploy.

## Live findings
- **Live run completed (2026-12-17)** for `B0D1XD1ZV3`: real fetch, Claude Opus 5.5, score 51 → 99, $0.084.
- **Live test attempt (2026-12-17):** blocked, see `docs/process/LIVE-TEST-REPORT.md`. The key was not present in the session shell and Amazon served a CAPTCHA on every fetch. Fixed a setup bug found on the way (blank `.env` values). Invalid input → `INVALID_ASIN` verified live.
- Direct fetch from the sandbox **worked** for several ASINs (title, brand, image, bullets parsed). Amazon still blocks datacenter IPs intermittently, so production should use `LISTING_SOURCES=direct_html,scraper_html` + `SCRAPER_API_KEY`.
- The brief's sample ASIN `B08N5WRWNW` (Echo Dot) now returns a real 404 (delisted). We use `B0D1XD1ZV3` (AirPods Pro 2) as the demo ASIN.
- Many listings have no description (A+ content only). We handle this: a `DESCRIPTION_MISSING` warning is recorded, the AI writes a description, and the UI explains why.

## Next steps
1. Owner reviews the UI and code.
2. Run the live LLM test (`docs/process/LIVE-TEST-REPORT.md` → "To finish"): needs `ANTHROPIC_API_KEY` in the process env and a fetch path past Amazon's CAPTCHA (ScraperAPI key, or retry later).
3. Deploy per `docs/process/DEPLOY.md`: Supabase → Cloud Run (migrate job + service) → Vercel.
4. Record the final video on a machine where the key and Amazon both work (your own computer is best: residential IP, no CAPTCHA): run the app, then `scripts/demo/build-video.sh <kokoro.onnx> <voices.bin> listinglift-demo.mp4` (without `DEMO_RUN_ID`).
5. Nice-to-haves (P1/P2 in scope doc): auth/workspaces, a durable queue (Cloud Tasks dispatcher behind `RunDispatcher`), bulk ASINs, re-optimize with user instructions, e2e Playwright suite in CI.

## Known issue: key not reaching cloud sessions
`ANTHROPIC_API_KEY` is listed on the Default cloud environment, but it was absent from both this session (resumed) and a freshly created session. Check the value in the environment settings, or run the live steps locally.

## Open questions for owner
- Scraping vendor for production (proposal: ScraperAPI).
- Default model stays `claude-opus-5-5` (≈ $0.03–0.06 per run at effort `medium`); `claude-sonnet-5-5` is the cheaper alternative.

## Environment notes
- Repo-local git author: Shubham Dubey; commit signing disabled locally; no AI co-author trailers.
- `m.media-amazon.com` (product images) is blocked in the sandbox only, so images show empty placeholders there.
