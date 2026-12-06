# What the backend and orchestrator containers share; sourced after env.sh.
SECRET=whsec_$(printf 'sma101-local-only-key' | base64)
BLOCK=(); for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do BLOCK+=(--add-host "$h:127.0.0.1"); done
COMMON=(--network sma101-internal "${BLOCK[@]}" -v "$D/fake-x.cjs:/sma101/fake-x.cjs:ro" -v $SMA101_LOG:/sma101-log
  -e DATABASE_URL=postgresql://sma101:sma101@sma101-postgres:5432/sma101 -e REDIS_URL=redis://sma101-redis:6379
  -e TEMPORAL_ADDRESS=sma101-temporal:7233 -e JWT_SECRET=sma101-local-only-not-a-secret
  -e FRONTEND_URL=$SMA101_FRONT -e NEXT_PUBLIC_BACKEND_URL=$SMA101_URL -e BACKEND_INTERNAL_URL=http://sma101-backend:3000
  -e STORAGE_PROVIDER=local -e UPLOAD_DIRECTORY=/sma101-log/uploads -e NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
  -e IS_GENERAL=true -e GROWTH_DESK_INTEGRATION_ID=sma101-x -e X_API_KEY=sma101-placeholder -e X_API_SECRET=sma101-placeholder
  -e SOCIAL_STATS_WEBHOOK_URL=http://sma101-receiver:4000/routine -e SOCIAL_STATS_WEBHOOK_SECRET=$SECRET
  -e NODE_OPTIONS="--require /sma101/fake-x.cjs")
# the branch's files over an app's dist; the orchestrator has no controllers
mounts() { for f in $(cat "$D/patches.txt"); do
  [ $1 = orchestrator ] && [[ $f == apps/* ]] && continue
  echo "-v $SMA101_LOG/patch/${f//\//__}.js:/app/apps/$1/dist/$f.js:ro"; done; }
