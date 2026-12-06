# Throwaway local stack (sma94-* containers): Postgres, Redis, Temporal
# (start-dev), the backend on :3994 and `next dev` on :4294. Only used to
# render the desk media library for screenshots; nothing here calls a
# social network.
export DATABASE_URL=postgresql://sma94:sma94@127.0.0.1:5994/sma94
export REDIS_URL=redis://127.0.0.1:6994
export TEMPORAL_ADDRESS=127.0.0.1:7994
export JWT_SECRET=sma94-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4294
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3994
export BACKEND_INTERNAL_URL=http://localhost:3994
export PORT=3994
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma94-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
# No NOT_SECURED: it turns off CORS credentials, and the uploader's XHR
# (classic and desk) needs them. Chrome takes Secure cookies on localhost.
