#!/usr/bin/env bash
# Throwaway SMA-99 stack. sma99-backend (the release image's backend) is only
# on sma99-internal (docker --internal: no route to the internet), pins
# api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com to
# 127.0.0.1 and preloads the fake X (fake-x.cjs). sma99-edge (edge.cjs) is the
# only container also on sma99-edge, publishing the backend on 127.0.0.1:3999.
# Placeholder secrets only. The frontend is this branch's, through next dev.
# The image is the branch base (.37); this branch's only backend change,
# media.repository.ts, is transpiled here and mounted over the image's copy.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA99_LOG/patch && chmod 777 $SMA99_LOG
REPO_JS=/app/apps/backend/dist/libraries/nestjs-libraries/src/database/prisma/media/media.repository.js
(cd "$D/../../.." && node -e '
const ts=require("typescript"),fs=require("fs");
const src=fs.readFileSync("libraries/nestjs-libraries/src/database/prisma/media/media.repository.ts","utf8");
const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true}}).outputText;
fs.writeFileSync(process.argv[1],out.replace("@gitroom/nestjs-libraries/database/prisma/prisma.service","../prisma.service"));' $SMA99_LOG/patch/media.repository.js)
docker network create --internal sma99-internal >/dev/null
docker network create sma99-edge >/dev/null
docker run -d --name sma99-postgres --network sma99-internal \
  -e POSTGRES_USER=sma99 -e POSTGRES_PASSWORD=sma99 -e POSTGRES_DB=sma99 postgres:17-alpine >/dev/null
docker run -d --name sma99-redis --network sma99-internal redis:7-alpine >/dev/null
docker run -d --name sma99-temporal --network sma99-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma99-postgres pg_isready -U sma99 -d sma99 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma99-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma99/fake-x.cjs:ro" -v $SMA99_LOG:/sma99-log
  -e DATABASE_URL=postgresql://sma99:sma99@sma99-postgres:5432/sma99 -e REDIS_URL=redis://sma99-redis:6379
  -e TEMPORAL_ADDRESS=sma99-temporal:7233 -e JWT_SECRET=sma99-local-only-not-a-secret
  -e FRONTEND_URL=$SMA99_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA99_URL -e BACKEND_INTERNAL_URL=http://sma99-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma99-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma99-placeholder -e X_API_SECRET=sma99-placeholder
  -e NODE_OPTIONS="--require /sma99/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA99_IMAGE pnpm run prisma-db-push >$SMA99_LOG/db-push.log 2>&1
docker run -d --name sma99-backend "${COMMON[@]}" -v $SMA99_LOG/patch/media.repository.js:$REPO_JS:ro -w /app/apps/backend $SMA99_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma99-edge --network sma99-edge "${BLOCK[@]}" -p 127.0.0.1:3999:3000 \
  -v "$D/edge.cjs:/sma99/edge.cjs:ro" -v $SMA99_LOG:/sma99-log $SMA99_IMAGE node /sma99/edge.cjs >/dev/null
docker network connect sma99-internal sma99-edge
until [ "$(curl -s -o /dev/null -w "%{http_code}" $SMA99_URL/)" = 200 ]; do sleep 2; done # the edge answers 502 until the backend is up
echo up
