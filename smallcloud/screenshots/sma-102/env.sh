# Throwaway SMA-102 stack (sma102-* containers).
# Placeholder values only: no .env or ~/Projects/postiz file is read, no real
# token anywhere.
export SMA102_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.45 # the deployed release, for its node and OS
export SMA102_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA102_URL=http://localhost:3902 # the backend, through sma102-edge
export SMA102_FRONT=http://localhost:4202 # this branch's frontend, next dev
export SMA102_LOG=/tmp/sma102-log
export PG="docker exec sma102-postgres psql -U sma102 -d sma102 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4202
export NEXT_PUBLIC_BACKEND_URL=$SMA102_URL BACKEND_INTERNAL_URL=$SMA102_URL FRONTEND_URL=$SMA102_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA102_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
