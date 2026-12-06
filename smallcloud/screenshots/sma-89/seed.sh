#!/usr/bin/env bash
# The local user and the desk's channel sma89-x (a fake X channel, token
# fake:fake), plus a second channel whose posts Insights must leave out. No
# posts yet: run.sh shows the empty page first, then runs seed-posts.mjs.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA89_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA89_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma89@example.com","password":"sma89-local-only-1","company":"SMA89 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
for c in "sma89-x viper_fx" "sma89-other other_account"; do set -- $c
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('$1','$1-internal','$ORG','Desk Tester','x','social','fake:fake','$2',false,false,false,now()+interval '1 year',now()) on conflict do nothing;" >/dev/null
done
grep -P '\tauth\t' $J | cut -f7 > $SMA89_LOG/auth
$PG 'select "apiKey" from "Organization" limit 1;' > $SMA89_LOG/key
echo "seeded"
