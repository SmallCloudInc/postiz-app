#!/usr/bin/env bash
# One throwaway user through the real register route, and the desk's channel
# ideas-x (a fake X channel, token fake:fake).
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$IDEAS_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $IDEAS_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"ideas@example.com","password":"ideas-local-only-1","company":"Ideas Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('ideas-x','ideas-x-internal','$ORG','Desk Tester','x','social','fake:fake','desk_tester',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $IDEAS_LOG/auth
$PG 'select "apiKey" from "Organization" limit 1;' > $IDEAS_LOG/key
