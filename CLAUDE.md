# CLAUDE.md — agent entry point

AI-powered Amazon Listing Optimizer (Next.js + Node/Fastify + PostgreSQL + Anthropic/Gemini). Built as a production product, not a prototype.

## Read first, every session
1. `docs/HANDOVER.md` — current state, next step, open questions.
2. `docs/process/WORKFLOW.md` — phases, the plan → review → implement → test → refine → document → commit loop, Definition of Done, how to resume.
3. `docs/process/ENGINEERING-STANDARDS.md` — folder structure, layering, code/test/security rules.
4. The design doc for the module you're touching (`docs/design/`), and `docs/decisions/` (ADRs).

## Hard rules
- Doc first: no code for a module before its design doc is approved by the owner (DB design before any code).
- Commits are authored by the **project owner** (repo-local git config). Do **not** add AI co-author/attribution trailers. Check `git log -1 --format='%an <%ae>'` before pushing.
- Conventional Commits; small, green commits; push to `main` after each unit.
- Never commit secrets; keep `.env.example` complete.
- No live Amazon/LLM calls in the default test suite.
- At the end of each unit: update `docs/HANDOVER.md` and `docs/CHANGELOG.md`.

## Key docs
- Brief: `docs/product/00-assignment-brief.md`
- Research: `docs/research/01-problem-research.md`
- Scope: `docs/product/01-scope-proposal.md` · PRD: `docs/product/02-PRD.md`
- Architecture: `docs/design/00-architecture.md` · Database: `docs/design/01-database.md`
- Exact LLM prompts (generated): `docs/PROMPTS.md` · Owner's prompts and process: `docs/process/AI-ASSISTED-DEVELOPMENT.md`
