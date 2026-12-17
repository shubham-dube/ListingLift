# 0001 — Phase-gated, doc-first workflow
- Status: Accepted
- Date: 2026-12-17

## Context
The owner wants a production-grade product, built deliberately one module at a time, resumable by any engineer or AI session without lost context.

## Decision
Work in gated phases (research → PRD → architecture → DB → module-by-module → UI → deploy). Each unit gets a design doc before code, tests before commit, and a HANDOVER update after. Commits go straight to `main`, authored by the owner.

## Alternatives considered
- Code-first prototyping: faster start, but loses the reasoning the brief explicitly grades (README, prompt rationale, walkthrough).
- Feature branches + PRs: useful for teams; overhead without reviewers.

## Consequences
More docs to maintain; in return any session can resume from `docs/HANDOVER.md`, and the README/video walkthrough largely write themselves from the design docs.
