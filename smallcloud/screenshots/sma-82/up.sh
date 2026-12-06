#!/usr/bin/env bash
# Throwaway SMA-82 stack from the release image of this branch's base (.38,
# 95897749). This branch's two backend files (compose.dto.ts and
# compose.service.ts: mode 'at') are transpiled here and mounted over the
# image's copies (no docker build). sma82-backend and sma82-orchestrator are
# only on sma82-internal (docker --internal: no route to the internet), pin
# api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com to
# 127.0.0.1 and preload the fake X (fake-x.cjs). sma82-edge, a plain TCP
# relay, is the only container also on a routed network, publishing the
# backend on 127.0.0.1:3982. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA82_LOG/patch $SMA82_LOG/uploads && chmod -R 777 $SMA82_LOG
DIST=/app/apps/backend/dist/libraries/nestjs-libraries/src
PATCHES=(database/prisma/compose/compose.service dtos/compose/compose.dto)
(cd "$SMA82_ROOT" && node -e '
const ts=require("typescript"),fs=require("fs"),path=require("path");
const [out,...files]=process.argv.slice(1);
for (const f of files) {
  const src="libraries/nestjs-libraries/src/"+f+".ts";
  let js=ts.transpileModule(fs.readFileSync(src,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true,esModuleInterop:true}}).outputText;
  // the dist resolves the path aliases to relative paths, as tsc-alias does
  const rel=(to)=>{let r=path.relative(path.dirname(src),to);return r.startsWith(".")?r:"./"+r;};
  js=js.replace(/require\("@gitroom\/nestjs-libraries\/([^"]+)"\)/g,(_,p)=>`require("${rel("libraries/nestjs-libraries/src/"+p)}")`)
       .replace(/require\("@gitroom\/helpers\/([^"]+)"\)/g,(_,p)=>`require("${rel("libraries/helpers/src/"+p)}")`);
  fs.writeFileSync(path.join(out,f.replace(/\//g,"__")+".js"),js);
}' $SMA82_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA82_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma82-internal >/dev/null
docker network create sma82-edge >/dev/null
docker run -d --name sma82-postgres --network sma82-internal \
  -e POSTGRES_USER=sma82 -e POSTGRES_PASSWORD=sma82 -e POSTGRES_DB=sma82 postgres:17-alpine >/dev/null
docker run -d --name sma82-redis --network sma82-internal redis:7-alpine >/dev/null
docker run -d --name sma82-temporal --network sma82-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma82-postgres pg_isready -U sma82 -d sma82 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma82-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma82/fake-x.cjs:ro" -v $SMA82_LOG:/sma82-log
  -e DATABASE_URL=postgresql://sma82:sma82@sma82-postgres:5432/sma82 -e REDIS_URL=redis://sma82-redis:6379
  -e TEMPORAL_ADDRESS=sma82-temporal:7233 -e JWT_SECRET=sma82-local-only-not-a-secret
  -e FRONTEND_URL=$SMA82_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA82_URL -e BACKEND_INTERNAL_URL=http://sma82-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma82-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma82-placeholder -e X_API_SECRET=sma82-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma82-x -e NODE_OPTIONS="--require /sma82/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA82_IMAGE pnpm run prisma-db-push >$SMA82_LOG/db-push.log 2>&1
docker run -d --name sma82-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA82_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma82-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA82_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma82-edge --network sma82-edge "${BLOCK[@]}" -p 127.0.0.1:3982:3000 $SMA82_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma82-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma82-internal sma82-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA82_URL/)" != "000" ] && break; sleep 2; done
echo up
