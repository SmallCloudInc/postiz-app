# Throwaway SMA-83 stack (sma83-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA83_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.38 # built from 95897749, this branch's base
export SMA83_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA83_URL=http://localhost:3983 # the backend, through sma83-edge
export SMA83_FRONT=http://localhost:4283 # this branch's frontend, next dev
export SMA83_LOG=/tmp/sma83-log
export PG="docker exec sma83-postgres psql -U sma83 -d sma83 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4283
export NEXT_PUBLIC_BACKEND_URL=$SMA83_URL BACKEND_INTERNAL_URL=$SMA83_URL FRONTEND_URL=$SMA83_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA83_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
