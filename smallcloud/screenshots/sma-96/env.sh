# Throwaway SMA-96 stack (sma96-* containers). Placeholder values only: no
# .env or ~/Projects/postiz file is read, no real token anywhere.
export SMA96_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.34 # backend; this PR only changes the frontend
export SMA96_URL=http://localhost:3996 # the backend, through sma96-edge
export SMA96_FRONT=http://localhost:4296 # this branch's frontend, next dev
export SMA96_LOG=/tmp/sma96-log
export PG="docker exec sma96-postgres psql -U sma96 -d sma96 -At -c"
# for next dev (this branch's frontend): cd apps/frontend && . env.sh && npx next dev -p 4296
export NEXT_PUBLIC_BACKEND_URL=$SMA96_URL BACKEND_INTERNAL_URL=$SMA96_URL FRONTEND_URL=$SMA96_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$SMA96_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
