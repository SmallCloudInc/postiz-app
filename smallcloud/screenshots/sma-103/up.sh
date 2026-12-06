#!/usr/bin/env bash
# Throwaway SMA-103 stack from the release image .45. The backend files this
# branch changes are transpiled here and mounted over the image's copies (no
# docker build). sma103-backend and sma103-orchestrator are only on
# sma103-internal (docker --internal: no route to the internet), pin the X hosts
# to 127.0.0.1 and preload the fake X (fake-x.cjs). sma103-edge, a plain TCP
# relay, is the only container also on a routed network, publishing the backend
# on 127.0.0.1:3913. Placeholder secrets only; the stats webhook is an address
# that doesn't resolve.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA103_LOG/patch $SMA103_LOG/uploads && (chmod -R 777 $SMA103_LOG 2>/dev/null || true)
DIST=/app/apps/backend/dist
P=libraries/nestjs-libraries/src
PATCHES=($P/database/prisma/{desk-replies/desk-replies.service,growth-desk/growth-desk.repository,growth-desk/growth-desk.service})
(cd "$SMA103_ROOT" && node -e '
const ts=require("typescript"),fs=require("fs"),path=require("path");
const [out,...files]=process.argv.slice(1);
const roots={"nestjs-libraries":"libraries/nestjs-libraries/src/",helpers:"libraries/helpers/src/",backend:"apps/backend/src/"};
for (const f of files) {
  const src=f+".ts";
  let js=ts.transpileModule(fs.readFileSync(src,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true,esModuleInterop:true}}).outputText;
  // the dist resolves the path aliases to relative paths, as tsc-alias does
  const rel=(to)=>{let r=path.relative(path.dirname(src),to);return r.startsWith(".")?r:"./"+r;};
  js=js.replace(/require\("@gitroom\/(nestjs-libraries|helpers|backend)\/([^"]+)"\)/g,(_,r,p)=>`require("${rel(roots[r]+p)}")`);
  fs.writeFileSync(path.join(out,f.replace(/\//g,"__")+".js"),js);
}' $SMA103_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA103_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma103-internal >/dev/null
docker network create sma103-edge >/dev/null
docker run -d --name sma103-postgres --network sma103-internal \
  -e POSTGRES_USER=sma103 -e POSTGRES_PASSWORD=sma103 -e POSTGRES_DB=sma103 postgres:17-alpine >/dev/null
docker run -d --name sma103-redis --network sma103-internal redis:7-alpine >/dev/null
docker run -d --name sma103-temporal --network sma103-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma103-postgres pg_isready -U sma103 -d sma103 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma103-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma103/fake-x.cjs:ro" -v $SMA103_LOG:/sma103-log
  -e DATABASE_URL=postgresql://sma103:sma103@sma103-postgres:5432/sma103 -e REDIS_URL=redis://sma103-redis:6379
  -e TEMPORAL_ADDRESS=sma103-temporal:7233 -e JWT_SECRET=sma103-local-only-not-a-secret
  -e FRONTEND_URL=$SMA103_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA103_URL -e BACKEND_INTERNAL_URL=http://sma103-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma103-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma103-placeholder -e X_API_SECRET=sma103-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma103-x
  -e SOCIAL_STATS_WEBHOOK_URL=http://sma103-nowhere.invalid/ -e SOCIAL_STATS_WEBHOOK_SECRET=sma103-placeholder -e NODE_OPTIONS="--require /sma103/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA103_IMAGE pnpm run prisma-db-push >$SMA103_LOG/db-push.log 2>&1
docker run -d --name sma103-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA103_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma103-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA103_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma103-edge --network sma103-edge "${BLOCK[@]}" -p 127.0.0.1:3913:3000 $SMA103_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma103-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma103-internal sma103-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA103_URL/)" != "000" ] && break; sleep 2; done
echo up
