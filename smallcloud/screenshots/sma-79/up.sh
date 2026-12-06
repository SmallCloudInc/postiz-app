#!/usr/bin/env bash
# Throwaway SMA-79 stack from the release image of this branch's base, with
# this branch's backend and orchestrator builds (apps/*/dist) mounted over the
# image's. sma79-backend and sma79-orchestrator are only on sma79-internal
# (docker --internal: no route to the internet) and pin api.x.com,
# api.twitter.com, upload.twitter.com, x.com and twitter.com to 127.0.0.1.
# sma79-edge, a plain TCP relay, is the only container also on sma79-edge, to
# publish the backend on 127.0.0.1:3979. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA79_LOG && chmod 777 $SMA79_LOG
docker network create --internal sma79-internal >/dev/null
docker network create sma79-edge >/dev/null
docker run -d --name sma79-postgres --network sma79-internal \
  -e POSTGRES_USER=sma79 -e POSTGRES_PASSWORD=sma79 -e POSTGRES_DB=sma79 postgres:17-alpine >/dev/null
docker run -d --name sma79-redis --network sma79-internal redis:7-alpine >/dev/null
docker run -d --name sma79-temporal --network sma79-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma79-postgres pg_isready -U sma79 -d sma79 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma79-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma79/fake-x.cjs:ro" -v $SMA79_LOG:/sma79-log
  -v "$SMA79_ROOT/apps/backend/dist:/app/apps/backend/dist:ro" -v "$SMA79_ROOT/apps/orchestrator/dist:/app/apps/orchestrator/dist:ro"
  -e DATABASE_URL=postgresql://sma79:sma79@sma79-postgres:5432/sma79 -e REDIS_URL=redis://sma79-redis:6379
  -e TEMPORAL_ADDRESS=sma79-temporal:7233 -e JWT_SECRET=sma79-local-only-not-a-secret
  -e FRONTEND_URL=http://localhost:4979 -e NEXT_PUBLIC_BACKEND_URL=$SMA79_URL -e BACKEND_INTERNAL_URL=http://sma79-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma79-placeholder -e X_API_SECRET=sma79-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma79-x -e NODE_OPTIONS="--require /sma79/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA79_IMAGE pnpm run prisma-db-push >$SMA79_LOG/db-push.log 2>&1
docker run -d --name sma79-backend "${COMMON[@]}" -w /app/apps/backend $SMA79_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma79-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA79_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma79-edge --network sma79-edge "${BLOCK[@]}" -p 127.0.0.1:3979:3000 $SMA79_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma79-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma79-internal sma79-edge
until curl -s -o /dev/null $SMA79_URL/; do sleep 2; done
echo up
