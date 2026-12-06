# Throwaway SMA-88 stack (sma88-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA88_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.40
export SMA88_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA88_URL=http://localhost:3988 # the backend, through sma88-edge
export SMA88_FRONT=http://localhost:4288 # this branch's frontend, next dev
export SMA88_LOG=/tmp/sma88-log
export PG="docker exec sma88-postgres psql -U sma88 -d sma88 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4288
export NEXT_PUBLIC_BACKEND_URL=$SMA88_URL BACKEND_INTERNAL_URL=$SMA88_URL FRONTEND_URL=$SMA88_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA88_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
