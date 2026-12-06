# Throwaway SMA-95 stack (sma95-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA95_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.34 # built from 47f5c1ec, this branch's base
export SMA95_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA95_URL=http://localhost:3995 # the backend, through sma95-edge
export SMA95_FRONT=http://localhost:4295 # next dev on the host
export SMA95_LOG=/tmp/sma95-log
export PG="docker exec sma95-postgres psql -U sma95 -d sma95 -At -c"
