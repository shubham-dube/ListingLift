# syntax=docker/dockerfile:1
# Backend image for Cloud Run. Build from the REPO ROOT (the shared package is a workspace dep):
#   docker build -f backend/Dockerfile -t listinglift-api .

FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY backend/package.json backend/
# Listed in the workspace; only its manifest is needed for a frozen install.
COPY frontend/package.json frontend/
RUN pnpm install --frozen-lockfile --filter @listinglift/backend...
COPY packages/shared packages/shared
COPY backend backend
RUN pnpm --filter @listinglift/backend build \
 && pnpm --filter @listinglift/backend deploy --prod --legacy /out

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
# Only what runs: bundled JS, SQL migrations, production node_modules.
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /repo/backend/dist ./dist
COPY --from=build --chown=node:node /repo/backend/drizzle ./drizzle
USER node
EXPOSE 8080
# Same image runs migrations as a Cloud Run Job: `node dist/migrate.js`.
CMD ["node", "dist/server.js"]
