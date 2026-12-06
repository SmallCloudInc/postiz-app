#!/usr/bin/env bash
# Throwaway SMA-104 stack. The backend (and the orchestrator, when it is built)
# is this branch's own build: the worktree is mounted read-only on the release
# image, no docker build. Run `pnpm run build:backend` first, and
# `pnpm run build:orchestrator` for the worker. The containers are only on
# sma104-internal (docker --internal: no route to the internet), pin the X hosts
# to 127.0.0.1 and preload the fake X (fake-x.cjs). sma104-edge, a plain TCP
# relay, is the only one also on a routed network, publishing the backend on
# 127.0.0.1:3904. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA104_LOG/uploads && (chmod -R 777 $SMA104_LOG 2>/dev/null || true)
docker network create --internal sma104-internal >/dev/null
docker network create sma104-edge >/dev/null
docker run -d --name sma104-postgres --network sma104-internal \
  -e POSTGRES_USER=sma104 -e POSTGRES_PASSWORD=sma104 -e POSTGRES_DB=sma104 postgres:17-alpine >/dev/null
docker run -d --name sma104-redis --network sma104-internal redis:7-alpine >/dev/null
docker run -d --name sma104-temporal --network sma104-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma104-postgres pg_isready -U sma104 -d sma104 >/dev/null 2>&1; do sleep 1; done
sleep 2
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com platform.twitter.com publish.twitter.com cdn.syndication.twimg.com pbs.twimg.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma104-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma104/fake-x.cjs:ro" -v $SMA104_LOG:/sma104-log -v "$SMA104_ROOT:/src:ro"
  -e DATABASE_URL=postgresql://sma104:sma104@sma104-postgres:5432/sma104 -e REDIS_URL=redis://sma104-redis:6379
  -e TEMPORAL_ADDRESS=sma104-temporal:7233 -e JWT_SECRET=sma104-local-only-not-a-secret
  -e FRONTEND_URL=$SMA104_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA104_URL -e BACKEND_INTERNAL_URL=http://sma104-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma104-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma104-placeholder -e X_API_SECRET=sma104-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma104-x
  -e NODE_OPTIONS="--require /sma104/fake-x.cjs")
# the release schema; this branch does not change it
docker run --rm "${COMMON[@]}" -w /app $SMA104_IMAGE pnpm run prisma-db-push >$SMA104_LOG/db-push-release.log 2>&1
docker run -d --name sma104-backend "${COMMON[@]}" -w /src/apps/backend $SMA104_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
[ -d "$SMA104_ROOT/apps/orchestrator/dist" ] && docker run -d --name sma104-orchestrator "${COMMON[@]}" -w /src/apps/orchestrator $SMA104_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma104-edge --network sma104-edge "${BLOCK[@]}" -p 127.0.0.1:3904:3000 $SMA104_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma104-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma104-internal sma104-edge
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA104_URL/)" != "000" ] && break; sleep 2; done
echo up
