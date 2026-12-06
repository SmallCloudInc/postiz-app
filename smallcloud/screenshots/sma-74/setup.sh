#!/usr/bin/env bash
# Throwaway user and fake X channel on the sma74 stack (env.sh). Registers a
# local user (sma74@example.com, a throwaway password), adds a fake X channel
# (no real token: fake-x.js answers X) and prints what run.sh needs.
U=http://localhost:3974
P="docker exec sma74-postgres psql -U sma74 -d sma74 -At -c"
curl -s -o /dev/null -c /tmp/sma74-cookies.txt -X POST $U/auth/register -H "Content-Type: application/json" \
  -d '{"email":"sma74@example.com","password":"sma74-local","company":"SMA74","provider":"LOCAL"}'
ORG=$($P 'select id from "Organization" limit 1;')
$P "update \"User\" set activated = true;" >/dev/null
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"tokenExpiration\", \"updatedAt\")
    values ('sma74-x', 'sma74-x-internal', '$ORG', 'SMA74 X', 'x', 'social', 'fake:fake', 'sma74local', now() + interval '1 year', now())
    on conflict do nothing;" >/dev/null
echo "export ORG=$ORG"
echo "export API_KEY=$($P 'select "apiKey" from "Organization" limit 1;')"
echo "export AUTH=$(grep -P '\tauth\t' /tmp/sma74-cookies.txt | cut -f7)"
