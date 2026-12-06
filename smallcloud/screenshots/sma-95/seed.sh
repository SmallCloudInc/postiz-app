#!/usr/bin/env bash
# Seeds the SMA-95 stack the way the QA pass found it: one throwaway user
# registered through the real register route, then two channels, added in this
# order so the list returns the LinkedIn page first:
# - sma95-li: a half-set-up LinkedIn page (inBetweenSteps), not disabled;
#   the old rail showed this one.
# - sma95-x: the desk's fake X channel @viper_fx (GROWTH_DESK_INTEGRATION_ID).
# No real token anywhere (fake:fake), and a 5-day streak like the Paper design.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA95_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA95_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma95@example.com","password":"sma95-local-only-1","company":"SMA95 Desk","provider":"LOCAL"}'
$PG 'update "User" set activated = true, name = '"'"'SMA95 Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"createdAt\", \"updatedAt\") values
 ('sma95-li','sma95-li-internal','$ORG','SmallCloud LinkedIn','linkedin-page','social','fake:fake','smallcloud',false,false,true,now()+interval '1 year',now()-interval '1 day',now())
 on conflict do nothing;" >/dev/null
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma95-x','sma95-x-internal','$ORG','Tharshan','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
$PG "update \"Organization\" set \"streakSince\" = now() - interval '4 days';" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $SMA95_LOG/auth
echo "org $ORG, session saved"
