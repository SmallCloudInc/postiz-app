# Throwaway local stack (sma72-* containers): Postgres, Redis, Temporal
# (start-dev), the backend from this branch on :3972. No orchestrator worker,
# so nothing can publish; nothing here calls X.
export DATABASE_URL=postgresql://sma72:sma72@127.0.0.1:5972/sma72
export REDIS_URL=redis://127.0.0.1:6972
export TEMPORAL_ADDRESS=127.0.0.1:7972
export JWT_SECRET=sma72-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4272
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3972
export BACKEND_INTERNAL_URL=http://localhost:3972
export PORT=3972
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma72-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
