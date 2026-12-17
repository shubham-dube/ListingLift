# HANDOVER — current state of the project

> Update this file at the end of every work unit. It is the first thing to read when resuming.

**Last updated:** 2026-12-17 · **Phase:** 1 — Research (done, awaiting owner review) → 2 — PRD (next)

## Where we are
- Repo initialized; docs skeleton, workflow, engineering standards, ADR-0001 in place.
- Research done: `docs/research/01-problem-research.md`.
- Scope proposal written: `docs/product/01-scope-proposal.md` (P0/P1/P2 + stack) — **awaiting owner sign-off**.
- No application code yet (by design: DB design must be approved first).

## Next step
1. Owner answers the open questions below / approves scope.
2. Write `docs/product/02-PRD.md` from the approved scope.
3. Then `docs/design/00-architecture.md` and `docs/design/01-database.md` for review.

## Open questions for owner
- Git author name/email for commits (repo-local config).
- GitHub repository to push to.
- Deadline strategy: the brief's deadline is **17 Dec 2026, 15:00 IST** (same day work started).
- Default LLM provider (Gemini / OpenAI) and API key.
- Hosting targets; product name.

## Environment notes
- The cloud dev container blocks outbound hosts by default; `www.amazon.com` (and the LLM API host) must be allowed in the environment's network settings for live fetch tests.
- Node 22, npm 10, Docker available in the dev container.

- `www.amazon.com` is now allowed in the dev environment. A plain HTTP fetch from this container gets a CAPTCHA page (HTTP 200, `validateCaptcha`), so the fetcher needs a proxy-API fallback in production. Headless-browser check has not been run yet: it needs the owner's approval in the session.

## Known risks
See `docs/research/01-problem-research.md` §3 (Amazon blocking datacenter IPs is the top risk for the deployed demo).
