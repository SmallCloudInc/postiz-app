#!/usr/bin/env bash
# Fixtures on the throwaway stack (env.sh): registers a local test user and
# adds two fake X channels with no real token. @viper_fx is disconnected
# (refreshNeeded), the state the desk must let him fix; @hirecrew_app is
# connected. mock-x.cjs answers as @viper_fx (id sma81-x-internal).
U=http://localhost:3981
P="docker exec sma81-postgres psql -U sma81 -d sma81 -At -c"
curl -s -o /dev/null -X POST $U/auth/register -H "Content-Type: application/json" \
  -d '{"email":"sma81@example.com","password":"sma81-local","company":"SMA81","provider":"LOCAL"}'
$P "update \"User\" set activated = true;" >/dev/null
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", \"tokenExpiration\", \"updatedAt\")
    values ('sma81-x', 'sma81-x-internal', '$ORG', 'Tharshan', 'x', 'social', 'fake:fake', 'viper_fx', true, now() + interval '1 year', now()),
           ('sma81-x2', 'sma81-x2-internal', '$ORG', 'Hirecrew', 'x', 'social', 'fake:fake', 'hirecrew_app', false, now() + interval '1 year', now())
    on conflict do nothing;" >/dev/null
$P "update \"Organization\" set \"streakSince\" = now() - interval '4 days';" >/dev/null
$P 'select id, profile, "refreshNeeded", token from "Integration" order by id;'
