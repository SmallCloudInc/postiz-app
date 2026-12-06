#!/usr/bin/env bash
# Throwaway SMA-84 stack from the release image .40. The backend files this
# branch changes are transpiled here and mounted over the image's copies (no
# docker build). sma84-backend and sma84-orchestrator are only on
# sma84-internal (docker --internal: no route to the internet), pin the X hosts
# to 127.0.0.1 and preload the fake X (fake-x.cjs). sma84-edge, a plain TCP
# relay, is the only container also on a routed network, publishing the backend
# on 127.0.0.1:3984. Placeholder secrets only; the stats webhook is an address
# that doesn't resolve.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA84_LOG/patch $SMA84_LOG/uploads && (chmod -R 777 $SMA84_LOG 2>/dev/null || true)
DIST=/app/apps/backend/dist
P=libraries/nestjs-libraries/src
PATCHES=($P/database/prisma/{compose-slots/compose-slots.service,database.module,desk-replies/desk-replies.service,growth-desk/growth-desk.service,posts/posts.service,reviews/reviews.repository,reviews/reviews.service} $P/dtos/desk-replies/desk.replies.dto $P/integrations/social/x.provider apps/backend/src/api/api.module apps/backend/src/api/routes/desk.replies.controller)
(cd "$SMA84_ROOT" && node -e '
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
}' $SMA84_LOG/patch "${PATCHES[@]}")
MOUNTS=(); for f in "${PATCHES[@]}"; do MOUNTS+=(-v "$SMA84_LOG/patch/${f//\//__}.js:$DIST/$f.js:ro"); done
docker network create --internal sma84-internal >/dev/null
docker network create sma84-edge >/dev/null
docker run -d --name sma84-postgres --network sma84-internal \
  -e POSTGRES_USER=sma84 -e POSTGRES_PASSWORD=sma84 -e POSTGRES_DB=sma84 postgres:17-alpine >/dev/null
docker run -d --name sma84-redis --network sma84-internal redis:7-alpine >/dev/null
docker run -d --name sma84-temporal --network sma84-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma84-postgres pg_isready -U sma84 -d sma84 >/dev/null 2>&1; do sleep 1; done
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma84-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma84/fake-x.cjs:ro" -v $SMA84_LOG:/sma84-log
  -e DATABASE_URL=postgresql://sma84:sma84@sma84-postgres:5432/sma84 -e REDIS_URL=redis://sma84-redis:6379
  -e TEMPORAL_ADDRESS=sma84-temporal:7233 -e JWT_SECRET=sma84-local-only-not-a-secret
  -e FRONTEND_URL=$SMA84_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA84_URL -e BACKEND_INTERNAL_URL=http://sma84-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma84-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e STRIP_LINKS_FROM_X_POSTS=true -e X_API_KEY=sma84-placeholder -e X_API_SECRET=sma84-placeholder
  -e GROWTH_DESK_INTEGRATION_ID=sma84-x
  -e SOCIAL_STATS_WEBHOOK_URL=http://sma84-nowhere.invalid/ -e SOCIAL_STATS_WEBHOOK_SECRET=sma84-placeholder -e NODE_OPTIONS="--require /sma84/fake-x.cjs")
docker run --rm "${COMMON[@]}" -w /app $SMA84_IMAGE pnpm run prisma-db-push >$SMA84_LOG/db-push.log 2>&1
docker run -d --name sma84-backend "${COMMON[@]}" "${MOUNTS[@]}" -w /app/apps/backend $SMA84_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
docker run -d --name sma84-orchestrator "${COMMON[@]}" -w /app/apps/orchestrator $SMA84_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
docker run -d --name sma84-edge --network sma84-edge "${BLOCK[@]}" -p 127.0.0.1:3984:3000 $SMA84_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma84-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma84-internal sma84-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA84_URL/)" != "000" ] && break; sleep 2; done
echo up
