#!/usr/bin/env bash
# Starts the SMA-100 stack. sma100-backend is only on sma100-internal (docker
# --internal: no route to the internet) and pins the X hosts to 127.0.0.1.
# There is no orchestrator, so no workflow can run and nothing can publish.
# sma100-edge, a plain TCP relay, is the only container also on a normal
# network, to publish the backend on 127.0.0.1:3100.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
docker network create --internal sma100-internal >/dev/null
docker network create sma100-edge >/dev/null
docker run -d --name sma100-postgres --network sma100-internal \
  -e POSTGRES_USER=sma100 -e POSTGRES_PASSWORD=sma100 -e POSTGRES_DB=sma100 postgres:17-alpine >/dev/null
docker run -d --name sma100-redis --network sma100-internal redis:7-alpine >/dev/null
docker run -d --name sma100-temporal --network sma100-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma100-postgres pg_isready -U sma100 -d sma100 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma100-internal "${BLOCK[@]}"
  -e DATABASE_URL=postgresql://sma100:sma100@sma100-postgres:5432/sma100 -e REDIS_URL=redis://sma100-redis:6379
  -e TEMPORAL_ADDRESS=sma100-temporal:7233 -e JWT_SECRET=sma100-local-only-not-a-secret
  -e FRONTEND_URL=$SMA100_WEB -e NEXT_PUBLIC_BACKEND_URL=$SMA100_API -e BACKEND_INTERNAL_URL=http://sma100-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma100-placeholder -e X_API_SECRET=sma100-placeholder)
docker run --rm "${COMMON[@]}" -w /app $SMA100_IMAGE pnpm run prisma-db-push >/tmp/sma100-db-push.log 2>&1
docker run -d --name sma100-backend "${COMMON[@]}" -w /app/apps/backend $SMA100_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma100-edge --network sma100-edge "${BLOCK[@]}" -p 127.0.0.1:3100:3000 $SMA100_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma100-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma100-internal sma100-edge
until curl -s -o /dev/null $SMA100_API/; do sleep 2; done
echo up
