#!/usr/bin/env bash
# Throwaway SMA-96 stack. sma96-backend (the release image's backend) is only
# on sma96-internal (docker --internal: no route to the internet), pins
# api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com to
# 127.0.0.1 and preloads the fake X (fake-x.cjs). sma96-edge (edge.cjs) is the
# only container also on sma96-edge, publishing the backend on 127.0.0.1:3996.
# Placeholder secrets only. The frontend is this branch's, through next dev.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA96_LOG && chmod 777 $SMA96_LOG
docker network create --internal sma96-internal >/dev/null
docker network create sma96-edge >/dev/null
docker run -d --name sma96-postgres --network sma96-internal \
  -e POSTGRES_USER=sma96 -e POSTGRES_PASSWORD=sma96 -e POSTGRES_DB=sma96 postgres:17-alpine >/dev/null
docker run -d --name sma96-redis --network sma96-internal redis:7-alpine >/dev/null
docker run -d --name sma96-temporal --network sma96-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma96-postgres pg_isready -U sma96 -d sma96 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma96-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma96/fake-x.cjs:ro" -v $SMA96_LOG:/sma96-log
  -e DATABASE_URL=postgresql://sma96:sma96@sma96-postgres:5432/sma96 -e REDIS_URL=redis://sma96-redis:6379
  -e TEMPORAL_ADDRESS=sma96-temporal:7233 -e JWT_SECRET=sma96-local-only-not-a-secret
  -e FRONTEND_URL=$SMA96_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA96_URL -e BACKEND_INTERNAL_URL=http://sma96-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma96-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma96-placeholder -e X_API_SECRET=sma96-placeholder
  -e NODE_OPTIONS="--require /sma96/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA96_IMAGE pnpm run prisma-db-push >$SMA96_LOG/db-push.log 2>&1
docker run -d --name sma96-backend "${COMMON[@]}" -w /app/apps/backend $SMA96_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma96-edge --network sma96-edge "${BLOCK[@]}" -p 127.0.0.1:3996:3000 \
  -v "$D/edge.cjs:/sma96/edge.cjs:ro" -v $SMA96_LOG:/sma96-log $SMA96_IMAGE node /sma96/edge.cjs >/dev/null
docker network connect sma96-internal sma96-edge
until [ "$(curl -s -o /dev/null -w "%{http_code}" $SMA96_URL/)" = 200 ]; do sleep 2; done # the edge answers 502 until the backend is up
echo up
