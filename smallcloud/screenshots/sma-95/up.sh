#!/usr/bin/env bash
# Throwaway SMA-95 stack from the release image of this branch's base, with
# this branch's backend build (apps/backend/dist) mounted over the image's.
# sma95-backend is only on sma95-internal (docker --internal: no route to the
# internet) and pins api.x.com, api.twitter.com, upload.twitter.com, x.com and
# twitter.com to 127.0.0.1. sma95-edge, a plain TCP relay, is the only
# container also on a routed network, to publish the backend on
# 127.0.0.1:3995. Placeholder secrets only.
#
# DESK_CHANNEL=sma95-x (default) sets GROWTH_DESK_INTEGRATION_ID;
# DESK_CHANNEL= (empty) leaves it unset, for the fallback run. Re-running
# with the stack up only recreates the backend.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
DESK_CHANNEL=${DESK_CHANNEL-sma95-x}
mkdir -p $SMA95_LOG && chmod 777 $SMA95_LOG
if ! docker container inspect sma95-postgres >/dev/null 2>&1; then
  docker network create --internal sma95-internal >/dev/null
  docker network create sma95-edge >/dev/null
  docker run -d --name sma95-postgres --network sma95-internal \
    -e POSTGRES_USER=sma95 -e POSTGRES_PASSWORD=sma95 -e POSTGRES_DB=sma95 postgres:17-alpine >/dev/null
  docker run -d --name sma95-redis --network sma95-internal redis:7-alpine >/dev/null
  docker run -d --name sma95-temporal --network sma95-internal temporalio/temporal:latest \
    server start-dev --ip 0.0.0.0 --namespace default >/dev/null
  until docker exec sma95-postgres pg_isready -U sma95 -d sma95 >/dev/null 2>&1; do sleep 1; done
fi
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma95-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma95/fake-x.cjs:ro" -v $SMA95_LOG:/sma95-log
  -v "$SMA95_ROOT/apps/backend/dist:/app/apps/backend/dist:ro"
  -e DATABASE_URL=postgresql://sma95:sma95@sma95-postgres:5432/sma95 -e REDIS_URL=redis://sma95-redis:6379
  -e TEMPORAL_ADDRESS=sma95-temporal:7233 -e JWT_SECRET=sma95-local-only-not-a-secret
  -e FRONTEND_URL=$SMA95_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA95_URL -e BACKEND_INTERNAL_URL=http://sma95-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e NOT_SECURED=true -e X_API_KEY=sma95-placeholder -e X_API_SECRET=sma95-placeholder
  -e LINKEDIN_CLIENT_ID=sma95-placeholder -e LINKEDIN_CLIENT_SECRET=sma95-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=$DESK_CHANNEL -e NODE_OPTIONS="--require /sma95/fake-x.cjs")
if [ ! -f $SMA95_LOG/db-push.done ]; then
  docker run --rm "${COMMON[@]}" -w /app $SMA95_IMAGE pnpm run prisma-db-push >$SMA95_LOG/db-push.log 2>&1
  touch $SMA95_LOG/db-push.done
fi
docker rm -f sma95-backend >/dev/null 2>&1 || true
docker run -d --name sma95-backend "${COMMON[@]}" -w /app/apps/backend $SMA95_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
if ! docker container inspect sma95-edge >/dev/null 2>&1; then
  docker run -d --name sma95-edge --network sma95-edge "${BLOCK[@]}" -p 127.0.0.1:3995:3000 $SMA95_IMAGE \
    node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma95-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
  docker network connect sma95-internal sma95-edge
fi
until curl -s -o /dev/null $SMA95_URL/; do sleep 2; done
echo "up (GROWTH_DESK_INTEGRATION_ID=${DESK_CHANNEL:-unset})"
