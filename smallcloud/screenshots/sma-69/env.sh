# Throwaway local stack (sma69-* containers). X is fake-x.js: no real token,
# nothing reaches X. STRIP_LINKS_FROM_X_POSTS on, as on forge.
export DATABASE_URL=postgresql://sma69:sma69@127.0.0.1:5969/sma69
export REDIS_URL=redis://127.0.0.1:6969
export TEMPORAL_ADDRESS=127.0.0.1:7969
export JWT_SECRET=sma69-local-only
export FRONTEND_URL=http://localhost:4269
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3969
export BACKEND_INTERNAL_URL=http://localhost:3969
export PORT=3969
export ORCHESTRATOR_PORT=3970
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma69-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
export STRIP_LINKS_FROM_X_POSTS=true
export X_API_KEY=fake X_API_SECRET=fake
export SOCIAL_STATS_WEBHOOK_URL=http://127.0.0.1:4969/routine
export SOCIAL_STATS_WEBHOOK_SECRET=sma69-local-only-secret
export FAKE_X_LOG=/tmp/sma69-x-calls.log
export NODE_OPTIONS="--require $(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/fake-x.js"
