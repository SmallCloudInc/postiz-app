#!/usr/bin/env bash
# Fixtures for run.sh, on a throwaway local stack: sma57-postgres (Postgres 17),
# sma57-redis, sma57-temporal (temporal server start-dev), the backend on
# :3957, no orchestrator worker, so nothing can publish. After registering a
# user, this adds a fake X channel (no real token) and prints the API key.
P="docker exec sma57-postgres psql -U sma57 -d sma57 -At -c"
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile)
    values ('sma57-x', 'sma57-x-internal', '$ORG', 'SMA57 X', 'x', 'social', 'not-a-real-token', 'sma57local')
    on conflict do nothing;" >/dev/null
echo "API_KEY=$($P 'select "apiKey" from "Organization" limit 1;')"
