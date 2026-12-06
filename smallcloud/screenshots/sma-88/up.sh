#!/usr/bin/env bash
# Throwaway SMA-88 stack from the release image .40. This branch's growth desk
# files (repository, service, verified DTO, session controller) are transpiled
# here and mounted over the image's copies (no docker build). No orchestrator:
# nothing here can publish. sma88-backend is only on sma88-internal (docker
# --internal: no route to the internet), pins api.x.com, api.twitter.com,
# upload.twitter.com, x.com and twitter.com to 127.0.0.1 and preloads the fake
# X (fake-x.cjs). sma88-edge, a plain TCP relay, is the only container also on
# a routed network, publishing the backend on 127.0.0.1:3988. Placeholder
# secrets only.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA88_LOG/patch $SMA88_LOG/uploads && (chmod -R 777 $SMA88_LOG 2>/dev/null || true)
DIST=/app/apps/backend/dist
PATCHES=(libraries/nestjs-libraries/src/database/prisma/growth-desk/growth-desk.repository libraries/nestjs-libraries/src/database/prisma/growth-desk/growth-desk.service libraries/nestjs-libraries/src/dtos/weekly-reviews/put.verified.dto apps/backend/src/api/routes/weekly.reviews.controller)
(cd "$SMA88_ROOT" && node -e '
const ts=require("typescript"),fs=require("fs"),path=require("path");
const [out,...files]=process.argv.slice(1);
for (const f of files) {
  const src=f+".ts";
  let js=ts.transpileModule(fs.readFileSync(src,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true,esModuleInterop:true}}).outputText;
  // the dist resolves the path aliases to relative paths, as tsc-alias does
  const rel=(to)=>{let r=path.relative(path.dirname(src),to);return r.startsWith(".")?r:"./"+r;};
  js=js.replace(/require\("@gitroom\/nestjs-libraries\/([^"]+)"\)/g,(_,p)=>`require("${rel("libraries/nestjs-libraries/src/"+p)}")`)
       .replace(/require\("@gitroom\/helpers\/([^"]+)"\)/g,(_,p)=>`require("${rel("libraries/helpers/src/"+p)}")`);
  fs.writeFileSync(path.join(out,f.replace(/\//g,"__")+".js"),js);
}' $SMA88_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA88_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma88-internal >/dev/null
docker network create sma88-edge >/dev/null
docker run -d --name sma88-postgres --network sma88-internal \
  -e POSTGRES_USER=sma88 -e POSTGRES_PASSWORD=sma88 -e POSTGRES_DB=sma88 postgres:17-alpine >/dev/null
docker run -d --name sma88-redis --network sma88-internal redis:7-alpine >/dev/null
docker run -d --name sma88-temporal --network sma88-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma88-postgres pg_isready -U sma88 -d sma88 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma88-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma88/fake-x.cjs:ro" -v $SMA88_LOG:/sma88-log
  -e DATABASE_URL=postgresql://sma88:sma88@sma88-postgres:5432/sma88 -e REDIS_URL=redis://sma88-redis:6379
  -e TEMPORAL_ADDRESS=sma88-temporal:7233 -e JWT_SECRET=sma88-local-only-not-a-secret
  -e FRONTEND_URL=$SMA88_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA88_URL -e BACKEND_INTERNAL_URL=http://sma88-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma88-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma88-placeholder -e X_API_SECRET=sma88-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma88-x -e NODE_OPTIONS="--require /sma88/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA88_IMAGE pnpm run prisma-db-push >$SMA88_LOG/db-push.log 2>&1
docker run -d --name sma88-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA88_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma88-edge --network sma88-edge "${BLOCK[@]}" -p 127.0.0.1:3988:3000 $SMA88_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma88-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma88-internal sma88-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA88_URL/)" != "000" ] && break; sleep 2; done
echo up
