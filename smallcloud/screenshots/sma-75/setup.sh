#!/usr/bin/env bash
# Fixtures for run.sh on the throwaway stack (env.sh): registers a local user
# (no login of anyone real), adds two fake X channels (no real token): the
# growth desk's @viper_fx (sma75-viperfx, GROWTH_DESK_INTEGRATION_ID) and a
# @hirecrew_app one the desk must refuse, plus one draft post a research item
# can be marked used with. A second user's organization checks that another
# organization's API key gets nothing. Prints the env run.sh needs.
U=http://localhost:3985
P="docker exec sma75-postgres psql -U sma75 -d sma75 -At -c"
reg() { curl -s -o /dev/null -X POST $U/auth/register -H "Content-Type: application/json" \
  -d "{\"email\":\"$1@example.com\",\"password\":\"sma75-local\",\"company\":\"$2\",\"provider\":\"LOCAL\"}"; }
reg sma75 SMA75
reg sma75-other SMA75-other
ORG=$($P "select o.id from \"Organization\" o where o.name = 'SMA75';")
OTHER=$($P "select o.id from \"Organization\" o where o.name = 'SMA75-other';")
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\") values
    ('sma75-viperfx', 'sma75-viperfx-internal', '$ORG', 'viper_fx', 'x', 'social', 'not-a-real-token', 'viper_fx', now()),
    ('sma75-hirecrew', 'sma75-hirecrew-internal', '$ORG', 'hirecrew_app', 'x', 'social', 'not-a-real-token', 'hirecrew_app', now())
    on conflict do nothing;
    insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"updatedAt\")
    values ('sma75-draft', 'DRAFT', now() + interval '1 day', '$ORG', 'sma75-viperfx', '<p>A draft</p>', 'g-sma75', now())
    on conflict do nothing;" >/dev/null
AUTH=$(curl -s -D - -o /dev/null -X POST $U/auth/login -H "Content-Type: application/json" \
  -d '{"email":"sma75@example.com","password":"sma75-local","provider":"LOCAL"}' | tr -d '\r' | sed -n 's/^Set-Cookie: auth=\([^;]*\).*/\1/Ip')
echo "export ORG=$ORG"
echo "export API_KEY=$($P "select \"apiKey\" from \"Organization\" where id = '$ORG';")"
echo "export OTHER_API_KEY=$($P "select \"apiKey\" from \"Organization\" where id = '$OTHER';")"
echo "export AUTH=$AUTH"
