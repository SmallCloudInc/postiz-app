#!/usr/bin/env bash
# Throwaway Ideas stack. The backend (and the orchestrator, when it is built)
# is this branch's own build: the worktree is mounted read-only on the release
# image, no docker build. Run `pnpm run build:backend` first, and
# `pnpm run build:orchestrator` for the worker. The containers are only on
# ideas-internal (docker --internal: no route to the internet), pin the X hosts
# to 127.0.0.1 and preload the fake X (fake-x.cjs). ideas-edge, a plain TCP
# relay, is the only one also on a routed network, publishing the backend on
# 127.0.0.1:3985. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $IDEAS_LOG/uploads && (chmod -R 777 $IDEAS_LOG 2>/dev/null || true)
docker network create --internal ideas-internal >/dev/null
docker network create ideas-edge >/dev/null
docker run -d --name ideas-postgres --network ideas-internal \
  -e POSTGRES_USER=ideas -e POSTGRES_PASSWORD=ideas -e POSTGRES_DB=ideas postgres:17-alpine >/dev/null
docker run -d --name ideas-redis --network ideas-internal redis:7-alpine >/dev/null
docker run -d --name ideas-temporal --network ideas-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec ideas-postgres pg_isready -U ideas -d ideas >/dev/null 2>&1; do sleep 1; done
sleep 2
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network ideas-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/ideas/fake-x.cjs:ro" -v $IDEAS_LOG:/ideas-log -v "$IDEAS_ROOT:/src:ro"
  -e DATABASE_URL=postgresql://ideas:ideas@ideas-postgres:5432/ideas -e REDIS_URL=redis://ideas-redis:6379
  -e TEMPORAL_ADDRESS=ideas-temporal:7233 -e JWT_SECRET=ideas-local-only-not-a-secret
  -e FRONTEND_URL=$IDEAS_FRONT -e NEXT_PUBLIC_BACKEND_URL=$IDEAS_URL -e BACKEND_INTERNAL_URL=http://ideas-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/ideas-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=ideas-placeholder -e X_API_SECRET=ideas-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=ideas-x
  -e SOCIAL_DESK_WEBHOOK_URL=http://ideas-social:4000/hook -e SOCIAL_DESK_WEBHOOK_SECRET=ideas-placeholder -e SOCIAL_DESK_WEBHOOK_TOKEN=ideas-token
  -e MAGPIE_IMAGE_URL=$IDEAS_IMAGES_URL -e MAGPIE_IMAGE_KEY=ideas-image-key
  -e NODE_OPTIONS="--require /ideas/fake-x.cjs")
# the release's own schema first, then this branch's, as a deploy does
docker run --rm "${COMMON[@]}" -w /app $IDEAS_IMAGE pnpm run prisma-db-push >$IDEAS_LOG/db-push-release.log 2>&1
docker exec ideas-postgres pg_dump -s -U ideas ideas | grep -v restrict >$IDEAS_LOG/schema-before.sql
docker run --rm "${COMMON[@]}" -w /app $IDEAS_IMAGE \
  pnpm dlx prisma@6.5.0 db push --skip-generate --schema /src/libraries/nestjs-libraries/src/database/prisma/schema.prisma >$IDEAS_LOG/db-push-branch.log 2>&1
docker exec ideas-postgres pg_dump -s -U ideas ideas | grep -v restrict >$IDEAS_LOG/schema-after.sql
docker run -d --name ideas-social --network ideas-internal -v "$D/social.cjs:/social.cjs:ro" -v "$IDEAS_ROOT/node_modules:/node_modules:ro" -v $IDEAS_LOG:/ideas-log $IDEAS_IMAGE node /social.cjs >/dev/null
docker run -d --name ideas-images --network ideas-internal -v "$D/images.cjs:/images.cjs:ro" -v $IDEAS_LOG:/ideas-log $IDEAS_IMAGE node /images.cjs >/dev/null
docker run -d --name ideas-backend "${COMMON[@]}" -w /src/apps/backend $IDEAS_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
[ -d "$IDEAS_ROOT/apps/orchestrator/dist" ] && docker run -d --name ideas-orchestrator "${COMMON[@]}" -w /src/apps/orchestrator $IDEAS_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name ideas-edge --network ideas-edge "${BLOCK[@]}" -p 127.0.0.1:3985:3000 $IDEAS_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'ideas-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect ideas-internal ideas-edge
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' $IDEAS_URL/)" != "000" ] && break; sleep 2; done
echo up
