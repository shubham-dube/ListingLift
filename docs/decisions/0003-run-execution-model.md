# 0003 — Run execution model on Cloud Run
- Status: Proposed
- Date: 2026-12-17

## Context
A run takes ~5–40 s (Amazon fetch + LLM). Holding the HTTP request open that long is fragile (proxies, retries, mobile networks). Cloud Run by default throttles CPU when no request is in flight, so naive "fire and forget" background work can stall.

## Decision
- `POST /v1/runs` persists the run as `queued` and returns `202`; the client polls `GET /v1/runs/:id`.
- Execution goes through a `RunDispatcher` port. v1 ships `InProcessDispatcher` (bounded concurrency) and the Cloud Run service runs with **CPU always allocated** (`--no-cpu-throttling`).
- Robustness without a broker: atomic claim (`WHERE status='queued'`), heartbeat via `updated_at`, periodic reaper → `RUN_TIMEOUT`, graceful shutdown.
- A `CloudTasksDispatcher` is the planned upgrade path; the orchestrator (`RunService.execute`) is unchanged by it.

## Alternatives considered
- **Synchronous request** (do everything inside `POST`): simplest, but 30–60 s requests, no progress, duplicate work on client retry.
- **SSE-coupled execution** (work runs while the stream is open): progress push, but work dies with the connection.
- **Cloud Tasks from day 1:** most durable; adds GCP setup and an authenticated internal endpoint before the core product exists.
- **pg-boss / Postgres queue:** needs session-mode connections (not the Supabase transaction pooler) and a worker process.

## Consequences
- Instance-based billing on Cloud Run (slightly higher idle cost; mitigated with `min-instances=0`).
- An in-flight run can be lost on instance shutdown → surfaced as `RUN_TIMEOUT`, user can retry in one click.
