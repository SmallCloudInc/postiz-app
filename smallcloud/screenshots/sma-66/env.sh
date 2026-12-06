# Throwaway local stack (sma66-* containers): Postgres, Redis, Temporal
# (start-dev), the backend from this branch on :3966. No orchestrator worker,
# so nothing can publish; nothing here calls X.
export DATABASE_URL=postgresql://sma66:sma66@127.0.0.1:5966/sma66
export REDIS_URL=redis://127.0.0.1:6966
export TEMPORAL_ADDRESS=127.0.0.1:7966
export JWT_SECRET=sma66-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4266
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3966
export BACKEND_INTERNAL_URL=http://localhost:3966
export PORT=3966
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma66-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
