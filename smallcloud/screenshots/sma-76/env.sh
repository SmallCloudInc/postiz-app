# Throwaway local stack (sma76-* containers): Postgres, Redis, Temporal
# (start-dev), the backend on :3976 and `next dev` on :4276. Only used to
# render the desk shell for screenshots; nothing here calls a social network.
export DATABASE_URL=postgresql://sma76:sma76@127.0.0.1:5976/sma76
export REDIS_URL=redis://127.0.0.1:6976
export TEMPORAL_ADDRESS=127.0.0.1:7976
export JWT_SECRET=sma76-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4276
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3976
export BACKEND_INTERNAL_URL=http://localhost:3976
export PORT=3976
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma76-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
export NOT_SECURED=true
