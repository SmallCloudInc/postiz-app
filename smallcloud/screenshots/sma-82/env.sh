# Throwaway SMA-82 stack (sma82-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA82_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.38 # built from 95897749, this branch's base
export SMA82_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA82_URL=http://localhost:3982 # the backend, through sma82-edge
export SMA82_FRONT=http://localhost:4282 # this branch's frontend, next dev
export SMA82_LOG=/tmp/sma82-log
export PG="docker exec sma82-postgres psql -U sma82 -d sma82 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4282
export NEXT_PUBLIC_BACKEND_URL=$SMA82_URL BACKEND_INTERNAL_URL=$SMA82_URL FRONTEND_URL=$SMA82_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA82_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
