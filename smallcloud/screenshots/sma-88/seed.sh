#!/usr/bin/env bash
# Seeds the SMA-88 stack: one throwaway user registered through the real
# register route and the desk's channel sma88-x (a fake X channel, token
# fake:fake, GROWTH_DESK_INTEGRATION_ID). No weekly rows.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA88_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA88_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma88@example.com","password":"sma88-local-only-1","company":"SMA88 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma88-x','sma88-x-internal','$ORG','Desk Tester','x','social','fake:fake','desk_tester',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
$PG 'select "apiKey" from "Organization" limit 1;' > $SMA88_LOG/key
echo seeded
