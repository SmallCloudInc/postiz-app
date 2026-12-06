# Throwaway SMA-100 stack (sma100-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere. The backend
# is the release image (this branch changes no backend code); the frontend is
# `next dev` from this branch.
export SMA100_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.34
export SMA100_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export SMA100_API=http://localhost:3100 # the backend, through sma100-edge
export SMA100_WEB=http://localhost:4100 # next dev
export PG="docker exec sma100-postgres psql -U sma100 -d sma100 -At -c"
