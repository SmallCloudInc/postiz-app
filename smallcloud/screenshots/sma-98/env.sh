# Throwaway SMA-98 stack (sma98-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA98_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.34 # built from 47f5c1ec, this branch's base
export SMA98_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA98_NEXT=/tmp/sma98-next-prod # this branch's `next build` of apps/frontend (.next)
export SMA98_API=http://localhost:3998 # the backend, through sma98-edge
export SMA98_PROD=http://localhost:4998 # this branch's production frontend, through sma98-edge
export SMA98_DEV=http://localhost:4997 # this branch's frontend under `next dev`, through sma98-edge
export SMA98_LOG=/tmp/sma98-log
export PG="docker exec sma98-postgres psql -U sma98 -d sma98 -At -c"
