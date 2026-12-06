# Throwaway SMA-89 stack (sma89-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA89_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.40 # built from 2c684917, this branch's base
export SMA89_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA89_URL=http://localhost:3989 # the backend, through sma89-edge
export SMA89_FRONT=http://localhost:4289 # this branch's frontend, next dev
export SMA89_LOG=/tmp/sma89-log
export PG="docker exec sma89-postgres psql -U sma89 -d sma89 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4289
export NEXT_PUBLIC_BACKEND_URL=$SMA89_URL BACKEND_INTERNAL_URL=$SMA89_URL FRONTEND_URL=$SMA89_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA89_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
