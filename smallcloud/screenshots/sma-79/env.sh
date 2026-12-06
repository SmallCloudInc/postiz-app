# Throwaway SMA-79 stack (sma79-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA79_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.33 # built from 318fff2e, this branch's base
export SMA79_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA79_URL=http://localhost:3979 # the backend, through sma79-edge
export SMA79_LOG=/tmp/sma79-log
export PG="docker exec sma79-postgres psql -U sma79 -d sma79 -At -c"
export T="docker exec sma79-temporal temporal --address 127.0.0.1:7233"
