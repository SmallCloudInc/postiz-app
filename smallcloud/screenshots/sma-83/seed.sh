#!/usr/bin/env bash
# Seeds the SMA-83 stack: one throwaway user registered through the real
# register route, the desk's channel sma83-x (a fake X channel, token
# fake:fake, GROWTH_DESK_INTEGRATION_ID), two pictures uploaded through the
# session route, and one research item for today (ET) pushed with the org's
# API key.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA83_LOG/cookies.txt; F=$SMA83_LOG/fixtures; mkdir -p $F
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA83_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma83@example.com","password":"sma83-local-only-1","company":"SMA83 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma83-x','sma83-x-internal','$ORG','Desk Tester','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
COOKIE=$(grep -P '\tauth\t' $J | cut -f7); echo "$COOKIE" > $SMA83_LOG/auth
KEY=$($PG 'select "apiKey" from "Organization" limit 1;'); echo "$KEY" > $SMA83_LOG/key
magick -size 1200x675 'gradient:#1E2A55-#3B55C9' $F/launch-hero.png
magick -size 1200x675 'gradient:#DCE3FB-#F4F5F9' $F/board.png
for f in launch-hero.png board.png; do
  curl -sf -o /dev/null -H "auth: $COOKIE" -F "file=@$F/$f" "$SMA83_URL/media/upload-simple"
done
TODAY=$(TZ=America/Toronto date +%F)
curl -s -o $SMA83_LOG/research.json -w 'research %{http_code}\n' -X POST $SMA83_URL/public/v1/research -H "Authorization: $KEY" -H 'Content-Type: application/json' \
  -d '[{"kind":"post","date":"'$TODAY'","topic":"Review boards for AI-drafted posts","sourceUrl":"https://x.com/paper/status/1996069200000000001","sourcePostId":"1996069200000000001","authorHandle":"paper","authorFollowers":48200,"whyFits":"He shipped the same idea this week; a quote with his build log fits.","metrics":{"likes":812,"reposts":96},"medianMultiple":4.2}]'
$PG 'select id, kind, status from "ResearchItem";'
$PG 'select id, coalesce("originalName",name) from "Media" where "deletedAt" is null;'
echo "org $ORG seeded"
