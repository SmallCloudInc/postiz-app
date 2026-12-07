# Throwaway Ideas stack (ideas-* containers), shared by the Ideas PRs.
# Placeholder values only: no .env or ~/Projects/postiz file is read, no real
# token anywhere.
export IDEAS_IMAGE=smallcloud/postiz-app:v2.26.0-smallcloud.50 # the deployed release, for its node and OS
export IDEAS_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)
export IDEAS_URL=http://localhost:3985 # the backend, through ideas-edge
export IDEAS_FRONT=http://localhost:4285 # this branch's frontend, next dev
export IDEAS_LOG=/tmp/ideas-log
export IDEAS_IMAGES_URL=${IDEAS_IMAGES_URL-http://ideas-images:4100/mcp} # the fake image server (images.cjs); empty: Generate is off
export PG="docker exec ideas-postgres psql -U ideas -d ideas -At -c"
# this branch's frontend: cd apps/frontend && . <this dir>/env.sh && npx next dev -p 4285
export NEXT_PUBLIC_BACKEND_URL=$IDEAS_URL BACKEND_INTERNAL_URL=$IDEAS_URL FRONTEND_URL=$IDEAS_FRONT
export STORAGE_PROVIDER=local UPLOAD_DIRECTORY=$IDEAS_LOG/uploads NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads IS_GENERAL=true
