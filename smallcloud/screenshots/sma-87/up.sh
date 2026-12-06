#!/usr/bin/env bash
# Throwaway SMA-87 stack from the release image .40 (2c684917, this branch's
# base; the branch changes no backend file). sma87-backend and
# sma87-orchestrator are only on sma87-internal (docker --internal: no route
# to the internet), pin api.x.com, api.twitter.com, upload.twitter.com, x.com
# and twitter.com to
# 127.0.0.1 and preload the fake X (fake-x.cjs). sma87-edge, a plain TCP
# relay, is the only container also on a routed network, publishing the
# backend on 127.0.0.1:3987. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA87_LOG/patch $SMA87_LOG/uploads && (chmod -R 777 $SMA87_LOG 2>/dev/null || true)
docker network create --internal sma87-internal >/dev/null
docker network create sma87-edge >/dev/null
docker run -d --name sma87-postgres --network sma87-internal \
  -e POSTGRES_USER=sma87 -e POSTGRES_PASSWORD=sma87 -e POSTGRES_DB=sma87 postgres:17-alpine >/dev/null
docker run -d --name sma87-redis --network sma87-internal redis:7-alpine >/dev/null
docker run -d --name sma87-temporal --network sma87-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma87-postgres pg_isready -U sma87 -d sma87 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma87-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma87/fake-x.cjs:ro" -v $SMA87_LOG:/sma87-log
  -e DATABASE_URL=postgresql://sma87:sma87@sma87-postgres:5432/sma87 -e REDIS_URL=redis://sma87-redis:6379
  -e TEMPORAL_ADDRESS=sma87-temporal:7233 -e JWT_SECRET=sma87-local-only-not-a-secret
  -e FRONTEND_URL=$SMA87_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA87_URL -e BACKEND_INTERNAL_URL=http://sma87-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma87-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma87-placeholder -e X_API_SECRET=sma87-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma87-x -e NODE_OPTIONS="--require /sma87/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA87_IMAGE pnpm run prisma-db-push >$SMA87_LOG/db-push.log 2>&1
docker run -d --name sma87-backend "${COMMON[@]}" -w /app/apps/backend $SMA87_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma87-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA87_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma87-edge --network sma87-edge "${BLOCK[@]}" -p 127.0.0.1:3987:3000 $SMA87_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma87-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma87-internal sma87-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA87_URL/)" != "000" ] && break; sleep 2; done
echo up
