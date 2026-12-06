#!/usr/bin/env bash
# Throwaway QA stack from the live release image. qa-backend and qa-orchestrator
# are only on qa-internal (docker --internal: no route to the internet, so
# nothing can reach X); qa-frontend (nginx + next start) is also on qa-edge to
# publish 127.0.0.1:4906. Every qa container also pins api.x.com, api.twitter.com,
# upload.twitter.com, x.com and twitter.com to 127.0.0.1 (--add-host), so even
# qa-frontend's internet route can't reach them. Throwaway secrets only; no .env
# or ~/Projects/postiz file is read.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p /tmp/qa-desk-log && chmod 777 /tmp/qa-desk-log
docker network create --internal qa-internal >/dev/null
docker network create qa-edge >/dev/null
docker volume create qa-pg >/dev/null; docker volume create qa-uploads >/dev/null
docker run -d --name qa-postgres --network qa-internal -v qa-pg:/var/lib/postgresql/data \
  -e POSTGRES_USER=qa -e POSTGRES_PASSWORD=qa -e POSTGRES_DB=qa postgres:17-alpine >/dev/null
docker run -d --name qa-redis --network qa-internal redis:7-alpine >/dev/null
docker run -d --name qa-temporal --network qa-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec qa-postgres pg_isready -U qa -d qa >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network qa-internal "${BLOCK[@]}" -v qa-uploads:/uploads -v "$D/fake-x.cjs:/qa/fake-x.cjs:ro" -v /tmp/qa-desk-log:/qa-log
  -e DATABASE_URL=postgresql://qa:qa@qa-postgres:5432/qa -e REDIS_URL=redis://qa-redis:6379
  -e TEMPORAL_ADDRESS=qa-temporal:7233 -e JWT_SECRET=qa-local-only-not-a-secret
  -e FRONTEND_URL=$QA_URL -e NEXT_PUBLIC_BACKEND_URL=$QA_URL/api -e BACKEND_INTERNAL_URL=http://qa-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=qa-placeholder -e X_API_SECRET=qa-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=qa-x-viper -e NODE_OPTIONS="--require /qa/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $QA_IMAGE pnpm run prisma-db-push >/tmp/qa-desk-log/db-push.log 2>&1
docker run -d --name qa-backend "${COMMON[@]}" -w /app/apps/backend $QA_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name qa-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $QA_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name qa-frontend "${COMMON[@]}" -e NODE_OPTIONS= -p 127.0.0.1:4906:5000 \
  -v "$D/nginx-qa.conf:/etc/nginx/nginx.conf:ro" -w /app/apps/frontend $QA_IMAGE \
  sh -c 'nginx && exec npx next start -p 4200' >/dev/null
docker network connect qa-edge qa-frontend
echo up
