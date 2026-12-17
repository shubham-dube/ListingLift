# Deploy guide

## Current setup: shared VM
The live API runs on the free-tier `orvyn-api` VM next to ORVYN, not on Cloud Run.
1. Fill in `deploy/.env.deploy` (git-ignored). Use Supabase **pooler** URLs because the VM is IPv4-only: `DATABASE_URL` on port 6543, `DATABASE_MIGRATION_URL` on port 5432 with `?sslmode=require`, and `DATABASE_SSL=true`.
2. `bash deploy/deploy-vm.sh` builds, migrates and starts. To roll back: `TAG=<old tag> SKIP_BUILD=1 bash deploy/deploy-vm.sh`.
3. The hostname is a site block in ORVYN's `infra/gcp/Caddyfile`. After changing it, copy it to `/opt/orvyn/` and run `caddy reload` in the Caddy container.

The rest of this guide covers the Cloud Run alternative.

Target: **Supabase Postgres** · **API on Google Cloud Run** · **Next.js on Vercel**. Replace `PROJECT`, `REGION` (e.g. `asia-south1`), and URLs.

## 1. Database (Supabase)
1. Create a project. Copy the **transaction pooler** connection string (port 6543); prepared statements are already disabled in the client.
2. Migrations run from the API image (step 3), so there is nothing to run here manually. They need `pg_trgm`, which Supabase allows.

## 2. Secrets (Secret Manager)
```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com
```

```bash
printf '%s' "postgres://…pooler…:6543/postgres" | gcloud secrets create DATABASE_URL --data-file=-
```

```bash
printf '%s' "sk-ant-…" | gcloud secrets create ANTHROPIC_API_KEY --data-file=-
```

```bash
printf '%s' "scraperapi-key" | gcloud secrets create SCRAPER_API_KEY --data-file=-
```
Grant the Cloud Run runtime service account `roles/secretmanager.secretAccessor`.

## 3. Build and run migrations
Build from the repo root (the Dockerfile needs the shared package):
```bash
gcloud artifacts repositories create listinglift --repository-format=docker --location=REGION
```

```bash
gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/listinglift/api:latest --config=/dev/stdin . <<'EOF'
steps:
- name: gcr.io/cloud-builders/docker
  args: [build, -f, backend/Dockerfile, -t, REGION-docker.pkg.dev/PROJECT/listinglift/api:latest, .]
images: [REGION-docker.pkg.dev/PROJECT/listinglift/api:latest]
EOF
```
Migrations run as a Cloud Run **Job** from the same image, once per release, before shifting traffic:
```bash
gcloud run jobs create listinglift-migrate --image REGION-docker.pkg.dev/PROJECT/listinglift/api:latest --region REGION --command node --args dist/migrate.js --set-secrets DATABASE_URL=DATABASE_URL:latest
```

```bash
gcloud run jobs execute listinglift-migrate --region REGION --wait
```

## 4. API service
Runs execute in-process after the 202 response (ADR-0003), so **CPU must stay allocated** (`--no-cpu-throttling`). `--min-instances 1` avoids cold starts during demos.
```bash
gcloud run deploy listinglift-api --image REGION-docker.pkg.dev/PROJECT/listinglift/api:latest --region REGION --allow-unauthenticated --no-cpu-throttling --min-instances 1 --max-instances 5 --concurrency 40 --memory 512Mi --timeout 300 --set-secrets DATABASE_URL=DATABASE_URL:latest,ANTHROPIC_API_KEY=ANTHROPIC_API_KEY:latest,SCRAPER_API_KEY=SCRAPER_API_KEY:latest --set-env-vars LISTING_SOURCES=direct_html,scraper_html,CORS_ORIGINS=https://YOUR-APP.vercel.app,LOG_LEVEL=info
```
Check: `curl https://…run.app/ready` returns `{"status":"ready"}`.

To use Gemini instead: `LLM_PROVIDER=gemini` plus a `GEMINI_API_KEY` secret.

## 5. Frontend (Vercel)
1. Import the GitHub repo and set **Root Directory** to `frontend`. Vercel detects Next.js and pnpm; the workspace package `@listinglift/shared` is compiled through `transpilePackages`.
2. Set the environment variable `NEXT_PUBLIC_API_BASE_URL=https://listinglift-api-….run.app`.
3. Deploy, then put the Vercel URL into the API's `CORS_ORIGINS` (step 4) and redeploy the API.

## 6. Release checklist
- [ ] `pnpm test` is green
- [ ] Migration job executed
- [ ] `/ready` returns 200; one live run completes (title fetched, result scored, cost recorded)
- [ ] `CORS_ORIGINS` matches the Vercel domain
