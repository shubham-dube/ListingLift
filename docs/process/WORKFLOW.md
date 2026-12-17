# Workflow — how we work on this repo

This is the working agreement between the project owner and any engineer or AI agent working on this repo. Read it before starting any work. `CLAUDE.md` points here.

## 1. Phases (in order, each gated by owner sign-off)

| # | Phase | Output (in repo) | Gate |
|---|---|---|---|
| 1 | Research | `docs/research/*` | Owner reviews |
| 2 | Scope + PRD | `docs/product/01-scope-proposal.md`, `docs/product/02-PRD.md` | Owner approves PRD |
| 3 | Architecture | `docs/design/00-architecture.md` | Owner approves |
| 4 | DB design | `docs/design/01-database.md` (+ ERD) | Owner approves **before any code** |
| 5 | Module design → implementation, one module at a time | `docs/design/NN-<module>.md`, then code + tests | Design approved before coding each module |
| 6 | UI design → implementation | `docs/design/NN-ui-*.md` + mockups (artifacts/screens) | Owner approves design before building |
| 7 | Hardening, deploy, README, walkthrough notes | README, deploy docs | Owner verifies live URL |

Planned module order after DB: **backend foundation (config, logging, errors, DB, migrations) → Amazon fetcher → LLM optimizer + validator → run pipeline + API → frontend foundation → comparison UI → history UI → deploy**.

## 2. The loop for every unit of work

1. **Plan** — write/update the design doc for the unit: purpose, interfaces, data flow, edge cases, test plan. Keep it short and specific.
2. **Review** — owner approves (or we agree the change is small enough to skip). Record significant choices as an ADR in `docs/decisions/`.
3. **Implement** — smallest coherent change; follow `docs/process/ENGINEERING-STANDARDS.md`.
4. **Test** — unit tests for logic, integration tests for boundaries (DB, HTTP). Run the real thing when possible (call the API, open the UI, screenshot). Never mark done with failing tests.
5. **Refine** — fix what testing found; re-run.
6. **Document** — update the design doc if reality diverged, update `docs/HANDOVER.md` (state + next step), update `docs/CHANGELOG.md`.
7. **Commit & push** — see §3.

## 3. Git rules

- Branch: work directly on `main` (single owner, small team). Short-lived branches only for risky experiments.
- Commit small and often: one logical change per commit, always green (lint + typecheck + tests).
- **Author = project owner.** The repo-local git config sets `user.name` / `user.email` to the owner. Do not add AI co-author trailers. Verify with `git log -1 --format='%an <%ae>'` before pushing.
- Message format: [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary` — types `feat, fix, docs, refactor, test, chore, build, ci, perf`. Scopes: `backend, frontend, shared, db, fetcher, ai, ui, docs, infra`.
- Never commit secrets. `.env` is git-ignored; only `.env.example` is committed.
- Push after each completed unit: `git push origin main`.

## 4. Definition of Done (per unit)

- [ ] Design doc exists and matches the code
- [ ] Lint, typecheck, tests pass locally
- [ ] Edge cases from the design doc have tests
- [ ] Manually exercised end-to-end where applicable (evidence noted in HANDOVER)
- [ ] HANDOVER + CHANGELOG updated
- [ ] Committed with owner as author and pushed

## 5. How to resume work (new session / new engineer)

1. Read `CLAUDE.md` → `docs/HANDOVER.md` (current state, next step, open questions).
2. Skim the latest design doc for the active module and `docs/decisions/` index.
3. Run `git log --oneline -20` to see recent work.
4. Re-establish the local env (see README "Local setup"); run the test suite to confirm a green baseline.
5. Continue from "Next step" in HANDOVER. If anything there is stale, fix HANDOVER first.
