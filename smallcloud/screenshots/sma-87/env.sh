# Throwaway SMA-87 stack (sma87-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA87_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.40 # built from 2c684917, this branch's base
export SMA87_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA87_URL=http://localhost:3987 # the backend, through sma87-edge
export SMA87_FRONT=http://localhost:4287 # this branch's frontend, next dev
export SMA87_LOG=/tmp/sma87-log
export PG="docker exec sma87-postgres psql -U sma87 -d sma87 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4287
export NEXT_PUBLIC_BACKEND_URL=$SMA87_URL BACKEND_INTERNAL_URL=$SMA87_URL FRONTEND_URL=$SMA87_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA87_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
