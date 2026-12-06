#!/usr/bin/env bash
# Seeds the SMA-79 stack: one throwaway user registered through the real
# register route (session in $SMA79_LOG/auth), the desk's channel sma79-x
# (a fake X channel, no real token; GROWTH_DESK_INTEGRATION_ID) and a second
# fake X channel, sma79-x-other.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA79_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA79_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma79@example.com","password":"sma79-local-only-1","company":"SMA79 Desk","provider":"LOCAL"}'
$PG 'update "User" set activated = true;' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma79-x','sma79-x-internal','$ORG','SMA79 Viper','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now()),
 ('sma79-x-other','sma79-x-other-internal','$ORG','SMA79 Other','x','social','fake:fake','other_account',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $SMA79_LOG/auth
$PG 'select "apiKey" from "Organization" limit 1;' > $SMA79_LOG/key
echo "org $ORG, session saved"
