# Throwaway local stack (sma67-* containers), no real channel tokens.
# The two webhook keys are generated per run and never printed.
export DATABASE_URL=postgresql://sma67:sma67@127.0.0.1:5967/sma67
export REDIS_URL=redis://127.0.0.1:6967
export TEMPORAL_ADDRESS=127.0.0.1:7967
export JWT_SECRET=sma67-local-only
export FRONTEND_URL=http://localhost:4200
export BACKEND_INTERNAL_URL=http://localhost:3000
export ORCHESTRATOR_PORT=3967
export STORAGE_PROVIDER=local
export SOCIAL_STATS_WEBHOOK_URL=http://127.0.0.1:4967/routine
KEYS=/tmp/sma67-keys
[ -f $KEYS ] || { echo "TEST_KEY_WHSEC=whsec_$(openssl rand -base64 32)" > $KEYS; echo "TEST_KEY_RAW=$(openssl rand -hex 24)" >> $KEYS; }
set -a; . $KEYS; set +a
export SOCIAL_STATS_WEBHOOK_SECRET=$TEST_KEY_WHSEC
