#!/usr/bin/env bash
# Throwaway SMA-89 stack from the release image .40 (2c684917, this branch's
# base). This branch's backend files are transpiled here and mounted over the
# image's copies (no docker build). sma89-backend is only on sma89-internal
# (docker --internal: no route to the internet), pins the X hosts to 127.0.0.1
# and preloads the fake X (fake-x.cjs). sma89-edge, a plain TCP relay, is the
# only container also on a routed network, publishing the backend on
# 127.0.0.1:3989. There is no orchestrator, so nothing can publish a post.
# Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA89_LOG/patch $SMA89_LOG/uploads && (chmod -R 777 $SMA89_LOG 2>/dev/null || true)
DIST=/app/apps/backend/dist
P=libraries/nestjs-libraries/src
PATCHES=(apps/backend/src/api/api.module apps/backend/src/api/routes/insights.controller $P/dtos/insights/get.insights.dto
  $P/database/prisma/database.module $P/database/prisma/insights/insights.service $P/database/prisma/insights/insights.repository
  $P/database/prisma/growth-desk/growth-desk.service $P/database/prisma/growth-desk/growth-desk.repository $P/database/prisma/reviews/reviews.service)
(cd "$SMA89_ROOT" && node -e '
const ts=require("typescript"),fs=require("fs"),path=require("path");
const [out,...files]=process.argv.slice(1);
for (const f of files) {
  const src=f+".ts";
  let js=ts.transpileModule(fs.readFileSync(src,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true,esModuleInterop:true}}).outputText;
  // the dist resolves the path aliases to relative paths, as tsc-alias does
  const rel=(to)=>{let r=path.relative(path.dirname(src),to);return r.startsWith(".")?r:"./"+r;};
  js=js.replace(/require\("@gitroom\/(nestjs-libraries|helpers|backend)\/([^"]+)"\)/g,(_,lib,p)=>`require("${rel((lib==="backend"?"apps/backend":"libraries/"+lib)+"/src/"+p)}")`);
  fs.writeFileSync(path.join(out,f.replace(/\//g,"__")+".js"),js);
}' $SMA89_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA89_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma89-internal >/dev/null
docker network create sma89-edge >/dev/null
docker run -d --name sma89-postgres --network sma89-internal \
  -e POSTGRES_USER=sma89 -e POSTGRES_PASSWORD=sma89 -e POSTGRES_DB=sma89 postgres:17-alpine >/dev/null
docker run -d --name sma89-redis --network sma89-internal redis:7-alpine >/dev/null
docker run -d --name sma89-temporal --network sma89-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma89-postgres pg_isready -U sma89 -d sma89 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma89-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma89/fake-x.cjs:ro" -v $SMA89_LOG:/sma89-log
  -e DATABASE_URL=postgresql://sma89:sma89@sma89-postgres:5432/sma89 -e REDIS_URL=redis://sma89-redis:6379
  -e TEMPORAL_ADDRESS=sma89-temporal:7233 -e JWT_SECRET=sma89-local-only-not-a-secret
  -e FRONTEND_URL=$SMA89_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA89_URL -e BACKEND_INTERNAL_URL=http://sma89-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma89-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e X_API_KEY=sma89-placeholder -e X_API_SECRET=sma89-placeholder -e API_LIMIT=1000
  -e GROWTH_DESK_INTEGRATION_ID=sma89-x -e NODE_OPTIONS="--require /sma89/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA89_IMAGE pnpm run prisma-db-push >$SMA89_LOG/db-push.log 2>&1
docker run -d --name sma89-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA89_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma89-edge --network sma89-edge "${BLOCK[@]}" -p 127.0.0.1:3989:3000 $SMA89_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma89-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma89-internal sma89-edge
for i in $(seq 1 60); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA89_URL/)" != "000" ] && break; sleep 2; done
echo "backend answers $(curl -s -o /dev/null -w '%{http_code}' $SMA89_URL/)"
