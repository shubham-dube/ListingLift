# Live test report

**Date:** 2026-12-17 · **Status:** ⚠️ partial: the live LLM test is **blocked**. No AI output was produced, so output quality could not be judged.

## Environment
- Cloud sandbox: Postgres 16 on :5432 (trust auth), databases `listinglift` and `listinglift_test`; migrations applied.
- Node fetch through the sandbox proxy (`NODE_USE_ENV_PROXY=1`, `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`).
- API built (`pnpm build`) and started from `dist/server.js` on :8080.

## Blockers
1. **No Anthropic key in the process environment.** `ANTHROPIC_API_KEY` is configured on the cloud environment, but the variable was not set in this session's shell, so the API could only start with a placeholder key. Environment variables are applied when a session starts, so the next session on this environment should have it.
2. **Amazon served a robot check (CAPTCHA)** to the sandbox's datacenter IP for every fetch, including on a retry 40 s later. This is the intermittent block the handover already describes; production needs `LISTING_SOURCES=direct_html,scraper_html` and `SCRAPER_API_KEY`. `www.amazon.in` is also not on this environment's network allowlist (only `www.amazon.com` and `api.anthropic.com` are).

## Results
| Input | Expected | Status | Error | Duration | LLM calls |
|---|---|---|---|---|---|
| `not an asin!!` | 400 `INVALID_ASIN` | ✅ 400 `INVALID_ASIN` with a helpful message | n/a | sync | 0 |
| `B08N5WRWNW` (delisted) | `PRODUCT_NOT_FOUND` | ❌ not reached: `failed` | `FETCH_BLOCKED` (CAPTCHA) | 0.7 s | 0 |
| `B0D1XD1ZV3` | `completed` | ❌ not reached: `failed` | `FETCH_BLOCKED` (CAPTCHA) | 0.7 s | 0 |
| `B0BSHF7WHW` | `completed` | not run (fetch blocked) | n/a | n/a | n/a |
| amazon.in URL | `completed` | not run (host not allowed) | n/a | n/a | n/a |

The blocked runs failed fast with a typed, user-readable error, and `POST /v1/runs/:id/retry` created a new attempt as designed. The placeholder runs were deleted afterwards so the history stays clean.

## Findings and fixes
| # | Finding | Fix |
|---|---|---|
| 1 | **Bug:** `cp .env.example .env` (the README setup step) breaks both the migrator and the API. Blank lines such as `DATABASE_MIGRATION_URL=` and `LLM_MODEL=` arrive as `''`. `migrate.ts` used `??`, so it saw an empty URL ("DATABASE_MIGRATION_URL or DATABASE_URL is required"), and `loadConfig` rejected `''` as an invalid URL (and would have used `''` as the model name). | `loadConfig` now treats blank values as unset; `migrate.ts` uses `\|\|`. Test: `test/unit/config.test.ts`. |
| 2 | Pricing catalog checked against current Anthropic pricing (Opus 5.5 $4/$20, cache read $0.20, write $5; Sonnet 5.5 $2/$10, cache read $0.10; Haiku 5.5 $0.10/$0.50). | Correct; no change. |
| 3 | Anthropic SDK usage reviewed: `beta.messages.parse` + `betaZodOutputFormat`, `output_config.effort` (set explicitly, since Opus 5.5 defaults to `medium`), no `thinking: disabled` / `budget_tokens` (both 400 on Opus 5.5), refusal fallback via `server-side-fallback-2026-07-01` + `fallbacks: "default"`, `refusal` / `max_tokens` stop reasons handled, served model used for pricing, timeout in ms. | Correct; no change. |
| 4 | System prompt is ~3.2 K chars (~800 tokens), below the prompt-cache minimum, so adding `cache_control` would have no effect. | No change. |

## To finish the live test
1. Start a fresh session on the environment that holds `ANTHROPIC_API_KEY` (or export it in the shell that starts the API).
2. Get past the CAPTCHA: retry later, or set `LISTING_SOURCES=direct_html,scraper_html` with a ScraperAPI key (add `api.scraperapi.com` to the allowlist), and add `www.amazon.in` for the India test.
3. Re-run the five inputs above and fill in the scores, issues, repair calls, tokens, cost and served model.
