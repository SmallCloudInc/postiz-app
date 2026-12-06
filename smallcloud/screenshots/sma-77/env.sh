# Throwaway local stack (sma77-* containers). X is fake-x.js: no real token,
# nothing reaches X. STRIP_LINKS_FROM_X_POSTS on, as on forge. The secrets are
# random per run (kept in /tmp/sma77-secrets, never committed).
[ -f /tmp/sma77-secrets ] || printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > /tmp/sma77-secrets
. /tmp/sma77-secrets; export JWT_SECRET
export DATABASE_URL=postgresql://sma77:sma77@127.0.0.1:5977/sma77
export REDIS_URL=redis://127.0.0.1:6977
export TEMPORAL_ADDRESS=127.0.0.1:7977
export FRONTEND_URL=http://localhost:4277
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3977
export BACKEND_INTERNAL_URL=http://localhost:3977
export PORT=3977
export ORCHESTRATOR_PORT=3978
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma77-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
export STRIP_LINKS_FROM_X_POSTS=true
export X_API_KEY=sma77-not-a-key
export X_API_SECRET=sma77-not-a-secret
export FAKE_X_LOG=/tmp/sma77-x-calls.log
export NODE_OPTIONS="--require $(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/fake-x.js"
