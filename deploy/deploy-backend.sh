#!/usr/bin/env bash
# One-command backend deploy to Google Cloud Run.
#
#   cp deploy/.env.deploy.example deploy/.env.deploy   # fill in once
#   ./deploy/deploy-backend.sh                          # or: pnpm deploy:backend
#
# Idempotent: enables APIs, creates the Artifact Registry repo, stores secrets in
# Secret Manager (new version only when the value changed), builds the image with
# Cloud Build (no local Docker needed), runs DB migrations as a Cloud Run Job,
# deploys the service and checks /ready. DRY_RUN=1 prints the commands instead.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT/deploy/.env.deploy}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

DRY_RUN="${DRY_RUN:-0}"
log() { printf '\033[1;34m▶ %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
run() {
  if [[ "$DRY_RUN" == "1" ]]; then printf '  $ %s\n' "$*"; else "$@"; fi
}

command -v gcloud >/dev/null || die "gcloud CLI not found: https://cloud.google.com/sdk/docs/install"
PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
[[ -n "$PROJECT" ]] || die "Set GCP_PROJECT (or run: gcloud config set project <id>)"
if [[ "$DRY_RUN" != "1" ]]; then
  gcloud auth print-access-token >/dev/null 2>&1 || die "Not logged in: run gcloud auth login"
fi

REGION="${GCP_REGION:-asia-south1}"
SERVICE="${SERVICE_NAME:-listinglift-api}"
REPO="${AR_REPO:-listinglift}"
TAG="${IMAGE_TAG:-$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || date +%s)}"
IMAGE="$REGION-docker.pkg.dev/$PROJECT/$REPO/api:$TAG"
LLM_PROVIDER="${LLM_PROVIDER:-anthropic}"
LISTING_SOURCES="${LISTING_SOURCES:-direct_html}"
CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:3000}"

[[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL is required (Supabase pooler URL)"
case "$LLM_PROVIDER" in
  anthropic) [[ -n "${ANTHROPIC_API_KEY:-}" ]] || die "ANTHROPIC_API_KEY is required" ;;
  gemini) [[ -n "${GEMINI_API_KEY:-}" ]] || die "GEMINI_API_KEY is required" ;;
  *) die "LLM_PROVIDER must be anthropic or gemini" ;;
esac
if [[ "$LISTING_SOURCES" == *scraper_html* && -z "${SCRAPER_API_KEY:-}" ]]; then
  die "SCRAPER_API_KEY is required when LISTING_SOURCES includes scraper_html"
fi

log "Project $PROJECT · region $REGION · image $IMAGE"

log "Enabling APIs"
run gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  cloudbuild.googleapis.com secretmanager.googleapis.com --project "$PROJECT" --quiet

log "Artifact Registry repository"
if [[ "$DRY_RUN" == "1" ]] || ! gcloud artifacts repositories describe "$REPO" --location "$REGION" --project "$PROJECT" >/dev/null 2>&1; then
  run gcloud artifacts repositories create "$REPO" --repository-format=docker \
    --location "$REGION" --project "$PROJECT" --quiet || true
fi

# Store each secret; add a version only when the value changed.
SECRET_FLAGS=()
put_secret() {
  local name="$1" value="${!1:-}"
  [[ -n "$value" ]] || return 0
  SECRET_FLAGS+=("$name=$name:latest")
  if [[ "$DRY_RUN" == "1" ]]; then printf '  $ gcloud secrets versions add %s (value hidden)\n' "$name"; return 0; fi
  if ! gcloud secrets describe "$name" --project "$PROJECT" >/dev/null 2>&1; then
    printf '%s' "$value" | gcloud secrets create "$name" --data-file=- --project "$PROJECT" --quiet >/dev/null
  elif [[ "$(gcloud secrets versions access latest --secret "$name" --project "$PROJECT" 2>/dev/null)" != "$value" ]]; then
    printf '%s' "$value" | gcloud secrets versions add "$name" --data-file=- --project "$PROJECT" --quiet >/dev/null
  fi
}
log "Secrets"
for s in DATABASE_URL ANTHROPIC_API_KEY GEMINI_API_KEY SCRAPER_API_KEY; do put_secret "$s"; done

# Cloud Run uses the default compute service account unless RUN_SERVICE_ACCOUNT is set.
if [[ -z "${RUN_SERVICE_ACCOUNT:-}" ]]; then
  PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)' 2>/dev/null || echo 000000000000)"
  RUN_SERVICE_ACCOUNT="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"
fi
log "Granting secret access to $RUN_SERVICE_ACCOUNT"
run gcloud projects add-iam-policy-binding "$PROJECT" \
  --member "serviceAccount:$RUN_SERVICE_ACCOUNT" --role roles/secretmanager.secretAccessor \
  --condition=None --format none --quiet

log "Building image with Cloud Build"
run gcloud builds submit "$ROOT" --project "$PROJECT" --region "$REGION" \
  --config "$ROOT/deploy/cloudbuild.yaml" --substitutions "_IMAGE=$IMAGE" --quiet

SECRETS_CSV="$(IFS=,; echo "${SECRET_FLAGS[*]}")"
ENV_VARS="^@^LLM_PROVIDER=$LLM_PROVIDER@LISTING_SOURCES=$LISTING_SOURCES@CORS_ORIGINS=$CORS_ORIGINS@LOG_LEVEL=${LOG_LEVEL:-info}"
[[ -n "${LLM_MODEL:-}" ]] && ENV_VARS="$ENV_VARS@LLM_MODEL=$LLM_MODEL"

log "Running database migrations (Cloud Run Job)"
JOB="$SERVICE-migrate"
if [[ "$DRY_RUN" == "1" ]] || ! gcloud run jobs describe "$JOB" --region "$REGION" --project "$PROJECT" >/dev/null 2>&1; then
  JOB_VERB=create
else
  JOB_VERB=update
fi
run gcloud run jobs "$JOB_VERB" "$JOB" --image "$IMAGE" --region "$REGION" --project "$PROJECT" \
  --command node --args dist/migrate.js --set-secrets "DATABASE_URL=DATABASE_URL:latest" \
  --service-account "$RUN_SERVICE_ACCOUNT" --max-retries 1 --task-timeout 300 --quiet
run gcloud run jobs execute "$JOB" --region "$REGION" --project "$PROJECT" --wait --quiet

log "Deploying service $SERVICE"
# Runs execute in-process after the 202 response (ADR-0003): CPU must stay allocated.
run gcloud run deploy "$SERVICE" --image "$IMAGE" --region "$REGION" --project "$PROJECT" \
  --allow-unauthenticated --no-cpu-throttling --min-instances "${MIN_INSTANCES:-1}" \
  --max-instances "${MAX_INSTANCES:-5}" --concurrency 40 --memory 512Mi --timeout 300 \
  --service-account "$RUN_SERVICE_ACCOUNT" \
  --set-secrets "$SECRETS_CSV" --set-env-vars "$ENV_VARS" --quiet

if [[ "$DRY_RUN" == "1" ]]; then log "Dry run complete"; exit 0; fi
URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT" --format='value(status.url)')"
log "Checking $URL/ready"
for i in 1 2 3 4 5; do
  if curl -fsS "$URL/ready" >/dev/null; then
    printf '\n\033[1;32m✔ Deployed: %s\033[0m\n' "$URL"
    echo "  Next: set NEXT_PUBLIC_API_BASE_URL=$URL in Vercel and add your Vercel URL to CORS_ORIGINS."
    exit 0
  fi
  sleep $((i * 3))
done
die "Service deployed but /ready did not return 200; check: gcloud run services logs read $SERVICE --region $REGION"
