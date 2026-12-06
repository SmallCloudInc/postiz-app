# Throwaway SMA-101 stack (sma101-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA101_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.41 # built from 7fc0f0cd, without this branch
export SMA101_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA101_URL=http://localhost:3991 # the backend, through sma101-edge
export SMA101_FRONT=http://localhost:4291 # this branch's frontend, next dev
export SMA101_LOG=/tmp/sma101-log
export SMA101_TOKEN=sma101-local-only-token # the mock receiver wants this one
export PG="docker exec sma101-postgres psql -U sma101 -d sma101 -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4291
export NEXT_PUBLIC_BACKEND_URL=$SMA101_URL BACKEND_INTERNAL_URL=$SMA101_URL FRONTEND_URL=$SMA101_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA101_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
