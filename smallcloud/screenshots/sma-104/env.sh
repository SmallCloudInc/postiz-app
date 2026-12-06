# Throwaway SMA-104 stack (sma104-* containers).
# Placeholder values only: no .env or ~/Projects/postiz file is read, no real
# token anywhere.
export SMA104_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.47 # the deployed release, for its node and OS
export SMA104_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA104_URL=http://localhost:3904 # the backend, through sma104-edge
export SMA104_FRONT=http://localhost:4204 # this branch's frontend, next dev
export SMA104_LOG=/tmp/sma104-log
export PG="docker exec sma104-postgres psql -U sma104 -d sma104 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4204
export NEXT_PUBLIC_BACKEND_URL=$SMA104_URL BACKEND_INTERNAL_URL=$SMA104_URL FRONTEND_URL=$SMA104_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA104_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
