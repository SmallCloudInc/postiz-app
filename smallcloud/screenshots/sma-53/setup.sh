#!/usr/bin/env bash
# Fixtures for run.sh, on a throwaway local stack: sma53-postgres (Postgres 17,
# schema pushed with prisma db push, so it has PostReview.card), sma53-redis,
# sma53-temporal (temporal server start-dev), the backend on :3953 with
# FRONTEND_URL=http://localhost:4253, no orchestrator worker, so nothing can
# publish. Registers a local user, adds a fake X channel (no real token) and
# prints the env run.sh needs.
U=http://localhost:3953
P="docker exec sma53-postgres psql -U sma53 -d sma53 -At -c"
curl -s -o /dev/null -X POST $U/auth/register -H "Content-Type: application/json" \
  -d '{"email":"sma53@example.com","password":"sma53-local","company":"SMA53","provider":"LOCAL"}'
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile)
    values ('sma53-x', 'sma53-x-internal', '$ORG', 'SMA53 X', 'x', 'social', 'not-a-real-token', 'sma53local')
    on conflict do nothing;" >/dev/null
echo "export ORG=$ORG"
echo "export API_KEY=$($P 'select "apiKey" from "Organization" limit 1;')"
echo "export DB=postgresql://sma53:sma53@localhost:55453/sma53"
