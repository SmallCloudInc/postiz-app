#!/usr/bin/env bash
# Fixtures for the screenshots on the throwaway stack (env.sh), after
# registering one user: a fake X channel (no real token) named like the desk
# account, and a 5-day posting streak.
P="docker exec sma76-postgres psql -U sma76 -d sma76 -At -c"
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
    values ('sma76-x', 'sma76-x-internal', '$ORG', 'Tharshan', 'x', 'social', 'not-a-real-token', 'viper_fx', now())
    on conflict do nothing;" >/dev/null
$P "update \"Organization\" set \"streakSince\" = now() - interval '4 days';"
