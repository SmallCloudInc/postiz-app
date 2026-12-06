# Throwaway SMA-97 stack (sma97-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA97_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.34 # built from 47f5c1ec, this branch's base; no backend change here
export SMA97_URL=http://localhost:3997 # the backend, through sma97-edge
export SMA97_FRONT=http://localhost:4297 # next dev from this branch
export SMA97_LOG=/tmp/sma97-log
export PG="docker exec sma97-postgres psql -U sma97 -d sma97 -At -c"
