#!/usr/bin/env bash
# Fixtures for run.sh, after registering one throwaway user: the user is
# activated and the org gets a fake X channel (no real token; fake-x.js
# answers every X call) and a fake LinkedIn channel for the "other providers"
# check (never published: LinkedIn has no fake, the check stops at the save).
P="docker exec sma77-postgres psql -U sma77 -d sma77 -At -c"
$P 'update "User" set activated=true;' >/dev/null
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
    values ('sma77-x', 'sma77-x-internal', '$ORG', 'SMA77 X', 'x', 'social', 'not-a-real-token:not-a-real-secret', 'sma77local', now()),
           ('sma77-li', 'sma77-li-internal', '$ORG', 'SMA77 LinkedIn', 'linkedin', 'social', 'not-a-real-token', 'sma77local', now())
    on conflict do nothing;" >/dev/null
