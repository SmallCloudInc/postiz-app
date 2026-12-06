#!/usr/bin/env bash
# Seeds the SMA-98 stack: one throwaway user registered through the real
# register route, activated, and the desk's channel sma98-x (a fake X
# channel, no real token; GROWTH_DESK_INTEGRATION_ID).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
curl -s -o /dev/null -w 'register %{http_code}\n' -X POST $SMA98_API/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma98@example.com","password":"sma98-local-only-1","company":"SMA98 Desk","provider":"LOCAL"}'
$PG 'update "User" set activated = true;' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma98-x','sma98-x-internal','$ORG','SMA98 Viper','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
echo "org $ORG seeded"
