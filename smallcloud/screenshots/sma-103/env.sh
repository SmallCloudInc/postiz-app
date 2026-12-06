# Throwaway SMA-103 stack (sma103-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA103_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.45 # the deployed release
export SMA103_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA103_URL=http://localhost:3913 # the backend, through sma103-edge
export SMA103_FRONT=http://localhost:4213 # this branch's frontend, next dev
export SMA103_LOG=/tmp/sma103-log
export PG="docker exec sma103-postgres psql -U sma103 -d sma103 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4213
export NEXT_PUBLIC_BACKEND_URL=$SMA103_URL BACKEND_INTERNAL_URL=$SMA103_URL FRONTEND_URL=$SMA103_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA103_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
