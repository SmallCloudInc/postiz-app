# Throwaway local stack (sma75-* containers): Postgres, Redis, Temporal
# (start-dev), the backend from this branch on :3985. No orchestrator worker,
# no frontend; nothing here calls X.
export DATABASE_URL=postgresql://sma75:sma75@127.0.0.1:5975/sma75
export REDIS_URL=redis://127.0.0.1:6975
export TEMPORAL_ADDRESS=127.0.0.1:7975
export JWT_SECRET=sma75-local-only-not-a-secret
export FRONTEND_URL=http://localhost:4285
export NEXT_PUBLIC_BACKEND_URL=http://localhost:3985
export BACKEND_INTERNAL_URL=http://localhost:3985
export PORT=3985
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/sma75-uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export IS_GENERAL=true
# the growth desk's channel (set in setup.sh: the fake @viper_fx X channel)
export GROWTH_DESK_INTEGRATION_ID=sma75-viperfx
