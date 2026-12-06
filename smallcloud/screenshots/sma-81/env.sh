# Throwaway local stack (sma81-* containers): Postgres, Redis, Temporal
# (start-dev), the backend on :3981 and `next dev` on :4281. Nothing here
# reaches X: the X keys are placeholders and mock-x.cjs stands in for X's
# OAuth (see local-run.md).
export DATABASE_URL=postgresql://sma81:sma81@127.0.0.1:5981/sma81
export REDIS_URL=redis://127.0.0.1:6981
export TEMPORAL_ADDRESS=127.0.0.1:7981
export JWT_SECRET=sma81-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4281
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3981
export BACKEND_INTERNAL_URL=http://localhost:3981
export PORT=3981
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma81-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
export NOT_SECURED=true
export X_API_KEY=sma81-placeholder
export X_API_SECRET=sma81-placeholder
