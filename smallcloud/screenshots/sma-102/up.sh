#!/usr/bin/env bash
# Throwaway SMA-102 stack. The backend (and the orchestrator, when it is built)
# is this branch's own build: the worktree is mounted read-only on the release
# image, no docker build. Run `pnpm run build:backend` first, and
# `pnpm run build:orchestrator` for the worker. The containers are only on
# sma102-internal (docker --internal: no route to the internet), pin the X hosts
# to 127.0.0.1 and preload the fake X (fake-x.cjs). sma102-edge, a plain TCP
# relay, is the only one also on a routed network, publishing the backend on
# 127.0.0.1:3902. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA102_LOG/uploads && (chmod -R 777 $SMA102_LOG 2>/dev/null || true)
docker network create --internal sma102-internal >/dev/null
docker network create sma102-edge >/dev/null
docker run -d --name sma102-postgres --network sma102-internal \
  -e POSTGRES_USER=sma102 -e POSTGRES_PASSWORD=sma102 -e POSTGRES_DB=sma102 postgres:17-alpine >/dev/null
docker run -d --name sma102-redis --network sma102-internal redis:7-alpine >/dev/null
docker run -d --name sma102-temporal --network sma102-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma102-postgres pg_isready -U sma102 -d sma102 >/dev/null 2>&1; do sleep 1; done
sleep 2
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma102-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma102/fake-x.cjs:ro" -v $SMA102_LOG:/sma102-log -v "$SMA102_ROOT:/src:ro"
  -e DATABASE_URL=postgresql://sma102:sma102@sma102-postgres:5432/sma102 -e REDIS_URL=redis://sma102-redis:6379
  -e TEMPORAL_ADDRESS=sma102-temporal:7233 -e JWT_SECRET=sma102-local-only-not-a-secret
  -e FRONTEND_URL=$SMA102_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA102_URL -e BACKEND_INTERNAL_URL=http://sma102-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma102-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma102-placeholder -e X_API_SECRET=sma102-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma102-x
  -e NODE_OPTIONS="--require /sma102/fake-x.cjs")
# the release's own schema first, then this branch's, as a deploy does
docker run --rm "${COMMON[@]}" -w /app $SMA102_IMAGE pnpm run prisma-db-push >$SMA102_LOG/db-push-release.log 2>&1
docker exec sma102-postgres pg_dump -s -U sma102 sma102 | grep -v restrict >$SMA102_LOG/schema-before.sql
docker run --rm "${COMMON[@]}" -w /app $SMA102_IMAGE \
  pnpm dlx prisma@6.5.0 db push --skip-generate --schema /src/libraries/nestjs-libraries/src/database/prisma/schema.prisma >$SMA102_LOG/db-push-branch.log 2>&1
docker exec sma102-postgres pg_dump -s -U sma102 sma102 | grep -v restrict >$SMA102_LOG/schema-after.sql
docker run -d --name sma102-backend "${COMMON[@]}" -w /src/apps/backend $SMA102_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
[ -d "$SMA102_ROOT/apps/orchestrator/dist" ] && docker run -d --name sma102-orchestrator "${COMMON[@]}" -w /src/apps/orchestrator $SMA102_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma102-edge --network sma102-edge "${BLOCK[@]}" -p 127.0.0.1:3902:3000 $SMA102_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma102-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma102-internal sma102-edge
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA102_URL/)" != "000" ] && break; sleep 2; done
echo up
