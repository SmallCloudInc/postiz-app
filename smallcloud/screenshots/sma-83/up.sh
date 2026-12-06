#!/usr/bin/env bash
# Throwaway SMA-83 stack from the release image .38 (95897749). This branch's
# compose files (compose.service.ts and compose.dto.ts: SMA-82's mode 'at';
# get.compose.slots.dto.ts: days up to 28, SMA-83) are transpiled here and
# mounted over the image's copies (no docker build). sma83-backend and sma83-orchestrator are
# only on sma83-internal (docker --internal: no route to the internet), pin
# api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com to
# 127.0.0.1 and preload the fake X (fake-x.cjs). sma83-edge, a plain TCP
# relay, is the only container also on a routed network, publishing the
# backend on 127.0.0.1:3983. Placeholder secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA83_LOG/patch $SMA83_LOG/uploads && (chmod -R 777 $SMA83_LOG 2>/dev/null || true)
DIST=/app/apps/backend/dist/libraries/nestjs-libraries/src
PATCHES=(database/prisma/compose/compose.service dtos/compose/compose.dto dtos/compose/get.compose.slots.dto)
(cd "$SMA83_ROOT" && node -e '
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
}' $SMA83_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA83_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma83-internal >/dev/null
docker network create sma83-edge >/dev/null
docker run -d --name sma83-postgres --network sma83-internal \
  -e POSTGRES_USER=sma83 -e POSTGRES_PASSWORD=sma83 -e POSTGRES_DB=sma83 postgres:17-alpine >/dev/null
docker run -d --name sma83-redis --network sma83-internal redis:7-alpine >/dev/null
docker run -d --name sma83-temporal --network sma83-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma83-postgres pg_isready -U sma83 -d sma83 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma83-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma83/fake-x.cjs:ro" -v $SMA83_LOG:/sma83-log
  -e DATABASE_URL=postgresql://sma83:sma83@sma83-postgres:5432/sma83 -e REDIS_URL=redis://sma83-redis:6379
  -e TEMPORAL_ADDRESS=sma83-temporal:7233 -e JWT_SECRET=sma83-local-only-not-a-secret
  -e FRONTEND_URL=$SMA83_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA83_URL -e BACKEND_INTERNAL_URL=http://sma83-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma83-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma83-placeholder -e X_API_SECRET=sma83-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma83-x -e NODE_OPTIONS="--require /sma83/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA83_IMAGE pnpm run prisma-db-push >$SMA83_LOG/db-push.log 2>&1
docker run -d --name sma83-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA83_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma83-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA83_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma83-edge --network sma83-edge "${BLOCK[@]}" -p 127.0.0.1:3983:3000 $SMA83_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma83-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma83-internal sma83-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA83_URL/)" != "000" ] && break; sleep 2; done
echo up
