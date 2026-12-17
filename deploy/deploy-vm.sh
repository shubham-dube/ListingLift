#!/usr/bin/env bash
# Deploy the API to the shared free-tier Compute Engine VM (the one that runs ORVYN).
#
#   bash deploy/deploy-vm.sh               # build, migrate, start
#   BUILD_ONLY=1 bash deploy/deploy-vm.sh  # build and push the image only
#   TAG=<tag> SKIP_BUILD=1 bash deploy/deploy-vm.sh   # deploy an existing image (also how you roll back)
#
# Needs: gcloud logged in and deploy/.env.deploy filled in. The public hostname is a
# site block in ORVYN's infra/gcp/Caddyfile. ORVYN's containers are not touched here.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

PROJECT="${PROJECT:-codescrybe-ai}"
ZONE="${ZONE:-us-central1-a}"
REGION="${ZONE%-*}"
VM="${VM:-orvyn-api}"
REPO=listinglift
TAG="${TAG:-$(date +%Y%m%d-%H%M%S)}"
IMAGE="$REGION-docker.pkg.dev/$PROJECT/$REPO/api:$TAG"
ENV_FILE=deploy/.env.deploy
DIR=/opt/listinglift

[[ -f "$ENV_FILE" ]] || { echo "$ENV_FILE missing"; exit 1; }
g() { gcloud --project "$PROJECT" "$@"; }

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  echo "== Build $IMAGE"
  g artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 ||
    g artifacts repositories create "$REPO" --repository-format=docker --location "$REGION" --quiet
  g builds submit . --config deploy/cloudbuild.yaml --substitutions "_IMAGE=$IMAGE" --quiet
fi
[[ "${BUILD_ONLY:-0}" == "1" ]] && { echo "== Built $IMAGE"; exit 0; }

echo "== Ship config"
g compute ssh "$VM" --zone "$ZONE" --command "sudo mkdir -p $DIR && sudo chown \$USER $DIR && chmod 700 $DIR"
g compute scp --zone "$ZONE" deploy/vm/docker-compose.yml "$ENV_FILE" "$VM:$DIR/"

echo "== Migrate and start"
g compute ssh "$VM" --zone "$ZONE" --command "
  set -e; cd $DIR
  mv .env.deploy .env.app; chmod 600 .env.app
  echo 'IMAGE=$IMAGE' > .env
  TOKEN=\$(curl -s -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token | grep -o '\"access_token\":\"[^\"]*\"' | cut -d'\"' -f4)
  echo \$TOKEN | sudo docker login -u oauth2accesstoken --password-stdin https://$REGION-docker.pkg.dev
  sudo docker compose pull listinglift-api
  sudo docker compose run --rm migrate
  sudo docker compose up -d --wait --wait-timeout 120 listinglift-api
  sudo docker compose ps; free -m"
echo "== Done: $IMAGE"
