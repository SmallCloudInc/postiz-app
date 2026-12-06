#!/usr/bin/env bash
# Throwaway SMA-97 stack: Postgres, Redis, Temporal (start-dev) and the
# backend from the release image of this branch's base (the change is
# frontend only). sma97-backend is only on sma97-internal (docker --internal:
# no route to the internet), pins api.x.com, api.twitter.com,
# upload.twitter.com, x.com and twitter.com to 127.0.0.1 and preloads
# fake-x.cjs. sma97-edge, a plain TCP relay, publishes it on 127.0.0.1:3997.
# The frontend is `next dev` from this branch on :4297 (front.sh).
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA97_LOG && chmod 777 $SMA97_LOG
docker network create --internal sma97-internal >/dev/null
docker network create sma97-edge >/dev/null
docker run -d --name sma97-postgres --network sma97-internal \
  -e POSTGRES_USER=sma97 -e POSTGRES_PASSWORD=sma97 -e POSTGRES_DB=sma97 postgres:17-alpine >/dev/null
docker run -d --name sma97-redis --network sma97-internal redis:7-alpine >/dev/null
docker run -d --name sma97-temporal --network sma97-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma97-postgres pg_isready -U sma97 -d sma97 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma97-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma97/fake-x.cjs:ro" -v $SMA97_LOG:/sma97-log
  -e DATABASE_URL=postgresql://sma97:sma97@sma97-postgres:5432/sma97 -e REDIS_URL=redis://sma97-redis:6379
  -e TEMPORAL_ADDRESS=sma97-temporal:7233 -e JWT_SECRET=sma97-local-only-not-a-secret
  -e FRONTEND_URL=$SMA97_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA97_URL -e BACKEND_INTERNAL_URL=http://sma97-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma97-placeholder -e X_API_SECRET=sma97-placeholder
  -e NODE_OPTIONS="--require /sma97/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA97_IMAGE pnpm run prisma-db-push >$SMA97_LOG/db-push.log 2>&1
docker run -d --name sma97-backend "${COMMON[@]}" -w /app/apps/backend $SMA97_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma97-edge --network sma97-edge "${BLOCK[@]}" -p 127.0.0.1:3997:3000 $SMA97_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma97-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma97-internal sma97-edge
until curl -s -o /dev/null $SMA97_URL/; do sleep 2; done
echo up
