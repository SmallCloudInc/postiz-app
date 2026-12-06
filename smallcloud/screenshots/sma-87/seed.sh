#!/usr/bin/env bash
# Seeds the SMA-87 stack: one throwaway user registered through the real
# register route, the desk's channel sma87-x (a fake X channel, token
# fake:fake) and four made-up ideas for today (ET), pushed with the org's API
# key as Social's push_research does.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA87_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA87_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma87@example.com","password":"sma87-local-only-1","company":"SMA87 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma87-x','sma87-x-internal','$ORG','Desk Tester','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $SMA87_LOG/auth
KEY=$($PG 'select "apiKey" from "Organization" limit 1;'); echo "$KEY" > $SMA87_LOG/key
T=$(TZ=America/Toronto date +%F); TOM=$(TZ=America/Toronto date -d tomorrow +%F)
cat > $SMA87_LOG/push.json <<J2
[{"kind":"post","date":"$T","topic":"Agents that keep working overnight","sourceUrl":"https://x.com/sma87_one/status/1996087000000000001","sourcePostId":"1996087000000000001","authorHandle":"sma87_one","authorFollowers":12942,"metrics":{"impressions":13455,"likes":96,"replies":10,"reposts":8,"bookmarks":77,"quotes":0},"medianMultiple":9.2,"formatShape":"numbered two steps, then a short closer","whyFits":"He runs his agents the same way: shared notes for state, and a ping when a thread ends.","material":"The shared wiki and the daily journals.","suggestedType":"how_to","suggestedSlot":"${TOM}T10:30"},
{"kind":"post","date":"$T","topic":"Hand a concrete task to your agent","sourceUrl":"https://x.com/sma87_two/status/1996087000000000002","sourcePostId":"1996087000000000002","authorHandle":"sma87_two","authorFollowers":6487,"metrics":{"impressions":6933,"likes":116,"bookmarks":146},"medianMultiple":1.7,"formatShape":"one-line hook plus a brief","whyFits":"A short brief is how he starts every coding thread.","material":"Any worker brief from this week.","suggestedType":"build_log","suggestedSlot":"${TOM}T17:30:00Z"},
{"kind":"post","date":"$T","topic":"A one-liner on self-hosting","sourceUrl":"https://x.com/sma87_three/status/1996087000000000003","sourcePostId":"1996087000000000003","authorHandle":"sma87_three","whyFits":"Pairs with his home lab. The median was not computed this run."},
{"kind":"post","date":"$T","topic":"First release notes with a caveat","sourceUrl":"https://x.com/sma87_four/status/1996087000000000004","sourcePostId":"1996087000000000004","authorHandle":"sma87_four","authorFollowers":54350,"metrics":{"impressions":98695,"likes":1591},"formatShape":"announcement with a caveat","whyFits":"He ships experimental things and says so.","suggestedType":"build_log"}]
J2
curl -s -o $SMA87_LOG/research.json -w 'research %{http_code}\n' -X POST $SMA87_URL/public/v1/research -H "Authorization: $KEY" -H 'Content-Type: application/json' -d @$SMA87_LOG/push.json
$PG 'select payload::json->>'"'"'topic'"'"', status from "ResearchItem";'
