# Throwaway local stack (sma74-* containers). X is fake-x.js: no real token,
# nothing reaches X. STRIP_LINKS_FROM_X_POSTS on, as on forge.
export DATABASE_URL=postgresql://sma74:sma74@127.0.0.1:5974/sma74
export REDIS_URL=redis://127.0.0.1:6974
export TEMPORAL_ADDRESS=127.0.0.1:7974
export JWT_SECRET=sma74-local-only
export FRONTEND_URL=http://localhost:4274
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3974
export BACKEND_INTERNAL_URL=http://localhost:3974
export PORT=3974
export ORCHESTRATOR_PORT=3975
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma74-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
export STRIP_LINKS_FROM_X_POSTS=true
export X_API_KEY=fake X_API_SECRET=fake
export SOCIAL_STATS_WEBHOOK_URL=http://127.0.0.1:4974/routine
export SOCIAL_STATS_WEBHOOK_SECRET=sma74-local-only-secret
export FAKE_X_LOG=/tmp/sma74-x-calls.log
export NODE_OPTIONS="--require $(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/fake-x.js"
