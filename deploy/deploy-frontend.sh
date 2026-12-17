#!/usr/bin/env bash
# One-command frontend deploy to Vercel (production).
#
#   NEXT_PUBLIC_API_BASE_URL=https://listinglift-api-xxxx.run.app ./deploy/deploy-frontend.sh
#
# First run links the project interactively (vercel link). Requires `vercel login`
# or VERCEL_TOKEN. The Vercel project's Root Directory must be `frontend`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API="${NEXT_PUBLIC_API_BASE_URL:?Set NEXT_PUBLIC_API_BASE_URL to the Cloud Run URL}"
TOKEN_ARGS=()
[[ -n "${VERCEL_TOKEN:-}" ]] && TOKEN_ARGS=(--token "$VERCEL_TOKEN")

cd "$ROOT"
npx --yes vercel@latest link --yes "${TOKEN_ARGS[@]}" >/dev/null
# Keep the production API URL in sync (remove + add makes it idempotent).
npx --yes vercel@latest env rm NEXT_PUBLIC_API_BASE_URL production --yes "${TOKEN_ARGS[@]}" >/dev/null 2>&1 || true
printf '%s' "$API" | npx --yes vercel@latest env add NEXT_PUBLIC_API_BASE_URL production "${TOKEN_ARGS[@]}" >/dev/null
URL="$(npx --yes vercel@latest deploy --prod --yes "${TOKEN_ARGS[@]}")"
printf '\n\033[1;32m✔ Frontend deployed: %s\033[0m\n' "$URL"
echo "  Remember: add $URL to the backend's CORS_ORIGINS and re-run ./deploy/deploy-backend.sh"
