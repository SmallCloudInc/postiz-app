#!/usr/bin/env bash
# Throwaway SMA-101 stack from the release image .41 (7fc0f0cd, without
# this branch; no docker build). This branch's changed backend files are transpiled
# and mounted over the image's copies. sma101-orchestrator starts WITHOUT them
# and without the token: it is the live behaviour before this PR. run.sh then
# replaces it (orchestrator.sh new). Everything but sma101-edge, a TCP relay
# to the backend, is only on sma101-internal (docker --internal: no route
# out); X hosts are pinned to 127.0.0.1 and the fake X is preloaded.
set -e
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
mkdir -p $SMA101_LOG/patch $SMA101_LOG/uploads && (chmod -R 777 $SMA101_LOG 2>/dev/null || true)
(cd "$SMA101_ROOT" && node -e '
const ts=require("typescript"),fs=require("fs"),path=require("path");
const [out,...files]=process.argv.slice(1);
const roots={"nestjs-libraries":"libraries/nestjs-libraries/src/",helpers:"libraries/helpers/src/",backend:"apps/backend/src/"};
for (const f of files) {
  let js=ts.transpileModule(fs.readFileSync(f+".ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,emitDecoratorMetadata:true,experimentalDecorators:true,removeComments:true,importHelpers:true,esModuleInterop:true}}).outputText;
  js=js.replace(/require\("@gitroom\/(nestjs-libraries|helpers|backend)\/([^"]+)"\)/g,(_,r,p)=>{const x=path.relative(path.dirname(f),roots[r]+p);return `require("${x.startsWith(".")?x:"./"+x}")`;});
  fs.writeFileSync(path.join(out,f.replace(/\//g,"__")+".js"),js);
}' $SMA101_LOG/patch $(cat "$D/patches.txt"))
docker network create --internal sma101-internal >/dev/null
docker network create sma101-edge >/dev/null
docker run -d --name sma101-postgres --network sma101-internal \
  -e POSTGRES_USER=sma101 -e POSTGRES_PASSWORD=sma101 -e POSTGRES_DB=sma101 postgres:17-alpine >/dev/null
docker run -d --name sma101-redis --network sma101-internal redis:7-alpine >/dev/null
docker run -d --name sma101-temporal --network sma101-internal temporalio/temporal:latest \
  server start-dev --ip 0.0.0.0 --namespace default >/dev/null
until docker exec sma101-postgres pg_isready -U sma101 -d sma101 >/dev/null 2>&1; do sleep 1; done
. "$D/common.sh"
docker run -d --name sma101-receiver --network sma101-internal "${BLOCK[@]}" -v "$D/receiver.cjs:/sma101/receiver.cjs:ro" \
  -e TEST_SECRET=$SECRET -e TEST_TOKEN=$SMA101_TOKEN $SMA101_IMAGE node /sma101/receiver.cjs >/dev/null
docker run --rm "${COMMON[@]}" -w /app $SMA101_IMAGE pnpm run prisma-db-push >$SMA101_LOG/db-push.log 2>&1
docker run -d --name sma101-backend "${COMMON[@]}" $(mounts backend) -e SOCIAL_STATS_WEBHOOK_TOKEN=$SMA101_TOKEN -w /app/apps/backend $SMA101_IMAGE \
  node --experimental-require-module ./dist/apps/backend/src/main.js >/dev/null
"$D/orchestrator.sh" old
docker run -d --name sma101-edge --network sma101-edge "${BLOCK[@]}" -p 127.0.0.1:3991:3000 $SMA101_IMAGE \
  node -e "const n=require('net');n.createServer(c=>{const s=n.connect(3000,'sma101-backend');c.pipe(s).pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(3000)" >/dev/null
docker network connect sma101-internal sma101-edge
for i in $(seq 1 90); do [ "$(curl -s -o /dev/null -w '%{http_code}' $SMA101_URL/)" != "000" ] && break; sleep 2; done
echo up
