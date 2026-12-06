#!/usr/bin/env bash
# Throwaway SMA-98 stack from the release image of this branch's base. The
# backend is the image's own (SMA-98 changes only the frontend). Two
# frontends run this branch's code: sma98-frontend serves this branch's
# production build ($SMA98_NEXT mounted over the image's .next, `next start`),
# sma98-frontend-dev runs `next dev` on this worktree. sma98-frontend-before
# is the release image's own frontend (the bug, for status-run.sh). All app containers are
# only on sma98-internal (docker --internal: no route to the internet) and pin
# api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com to
# 127.0.0.1. sma98-edge, a plain TCP relay, is the only container also on
# sma98-edge, to publish the backend and both frontends on 127.0.0.1.
# Placeholder secrets only. Build $SMA98_NEXT first, in apps/frontend:
#   NEXT_PUBLIC_BACKEND_URL=http://localhost:3998 FRONTEND_URL=http://localhost:4998 npx next build
# then copy .next to $SMA98_NEXT (the browser calls the backend at the build's URL).
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA98_LOG && chmod 777 $SMA98_LOG
docker network create --internal sma98-internal >/dev/null
docker network create sma98-edge >/dev/null
docker run -d --name sma98-postgres --network sma98-internal \
  -e POSTGRES_USER=sma98 -e POSTGRES_PASSWORD=sma98 -e POSTGRES_DB=sma98 postgres:17-alpine >/dev/null
docker run -d --name sma98-redis --network sma98-internal redis:7-alpine >/dev/null
docker run -d --name sma98-temporal --network sma98-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma98-postgres pg_isready -U sma98 -d sma98 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma98-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma98/fake-x.cjs:ro" -v $SMA98_LOG:/sma98-log
  -e DATABASE_URL=postgresql://sma98:sma98@sma98-postgres:5432/sma98 -e REDIS_URL=redis://sma98-redis:6379
  -e TEMPORAL_ADDRESS=sma98-temporal:7233 -e JWT_SECRET=sma98-local-only-not-a-secret
  -e FRONTEND_URL=http://localhost:4998 -e NEXT_PUBLIC_BACKEND_URL=$SMA98_API -e BACKEND_INTERNAL_URL=http://sma98-backend:3000
  -e NOT_SECURED=true -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma98-placeholder -e X_API_SECRET=sma98-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma98-x -e NODE_OPTIONS="--require /sma98/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA98_IMAGE pnpm run prisma-db-push >$SMA98_LOG/db-push.log 2>&1
# MAIN_URL: the backend also allows the dev frontend's origin (CORS)
docker run -d --name sma98-backend "${COMMON[@]}" -e MAIN_URL=$SMA98_DEV -w /app/apps/backend $SMA98_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma98-frontend "${COMMON[@]}" -v "$SMA98_NEXT:/app/apps/frontend/.next" \
  -w /app/apps/frontend $SMA98_IMAGE node /app/node_modules/next/dist/bin/next start -p 4200 >/dev/null
docker run -d --name sma98-frontend-dev --user "$(id -u):$(id -g)" -e HOME=/tmp "${COMMON[@]}" -e NODE_OPTIONS="--require /sma98/fake-x.cjs --max-old-space-size=8192" \
  -v "$SMA98_ROOT:$SMA98_ROOT" -w "$SMA98_ROOT/apps/frontend" $SMA98_IMAGE node "$SMA98_ROOT/node_modules/next/dist/bin/next" dev -p 4200 >/dev/null
docker run -d --name sma98-frontend-before "${COMMON[@]}" \
  -w /app/apps/frontend $SMA98_IMAGE node /app/node_modules/next/dist/bin/next start -p 4200 >/dev/null
docker run -d --name sma98-edge --network sma98-edge "${BLOCK[@]}" \
  -p 127.0.0.1:3998:3000 -p 127.0.0.1:4998:4998 -p 127.0.0.1:4997:4997 $SMA98_IMAGE \
  node -e "const n=require('net');for(const[p,h,t]of[[3000,'sma98-backend',3000],[4998,'sma98-frontend',4200],[4997,'sma98-frontend-dev',4200]])n.createServer(c=>{const s=n.connect(t,h);c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(p)" >/dev/null
docker network connect sma98-internal sma98-edge
until curl -s -o /dev/null $SMA98_API/; do sleep 2; done
until curl -s -o /dev/null $SMA98_PROD/auth; do sleep 2; done
echo up
