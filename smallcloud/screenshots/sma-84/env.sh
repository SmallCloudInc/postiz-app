# Throwaway SMA-84 stack (sma84-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA84_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.40 # the deployed release
export SMA84_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA84_URL=http://localhost:3984 # the backend, through sma84-edge
export SMA84_FRONT=http://localhost:4284 # this branch's frontend, next dev
export SMA84_LOG=/tmp/sma84-log
export PG="docker exec sma84-postgres psql -U sma84 -d sma84 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4284
export NEXT_PUBLIC_BACKEND_URL=$SMA84_URL BACKEND_INTERNAL_URL=$SMA84_URL FRONTEND_URL=$SMA84_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA84_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
