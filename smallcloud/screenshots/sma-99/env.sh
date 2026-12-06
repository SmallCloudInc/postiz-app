# Throwaway SMA-99 stack (sma99-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA99_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.37 # backend = this branch base; media.repository.js is mounted from this branch
export SMA99_URL=http://localhost:3999 # the backend, through sma99-edge
export SMA99_FRONT=http://localhost:4299 # this branch's frontend, next dev
export SMA99_LOG=/tmp/sma99-log
export PG="docker exec sma99-postgres psql -U sma99 -d sma99 -At -c"
# for next dev (this branch's frontend): cd apps/frontend && . env.sh && npx next dev -p 4299
export NEXT_PUBLIC_BACKEND_URL=$SMA99_URL BACKEND_INTERNAL_URL=$SMA99_URL FRONTEND_URL=$SMA99_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA99_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
