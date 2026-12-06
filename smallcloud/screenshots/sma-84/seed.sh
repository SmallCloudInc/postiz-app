#!/usr/bin/env bash
# Seeds the SMA-84 stack: one throwaway user through the real register route,
# the desk's channel sma84-x (a fake X channel, token fake:fake) and six reply
# items for today (ET), pushed with the org's API key. The target ids are
# snowflakes made from the age each thread should have; ...404 is a deleted
# post for the fake X.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA84_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA84_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma84@example.com","password":"sma84-local-only-1","company":"SMA84 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma84-x','sma84-x-internal','$ORG','Desk Tester','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $SMA84_LOG/auth
KEY=$($PG 'select "apiKey" from "Organization" limit 1;'); echo "$KEY" > $SMA84_LOG/key
python3 - "$(TZ=America/Toronto date +%F)" > $SMA84_LOG/items.json <<'P'
import json,sys,time
rows=[('adak',48200,31,35,'111','Asks how teams decide which AI drafts ship; that is his review board.','Say what the "no" button changed, with one number.'),
('jreyes',9100,12,80,'222','A thread on posting calendars he has a strong view on.','Argue for a queue over a calendar.'),
('miao',212000,140,540,'333','Open-source schedulers, where he runs a fork.','What keeping a fork in sync really costs.'),
('goneposter',3300,4,50,'404','Was a good question on slots.','How jitter works.'),
('samdev',15800,22,120,'555','Wants examples of agents with a human step.','Name the one step he never automates.'),
('lenap',700,2,200,'666','Small account, good question.','Point to the card format.')]
out=[]
for h,f,r,age,tail,why,ptr in rows:
    i=((int(time.time()*1000)-age*60000-1288834974657)<<22)//1000*1000+int(tail)
    out.append(dict(kind='reply',date=sys.argv[1],threadUrl=f'https://x.com/{h}/status/{i}',targetPostId=str(i),authorHandle=h,authorFollowers=f,replyCount=r,ageMinutes=age,whyFits=why,pointer=ptr))
print(json.dumps(out[::-1]))
P
curl -s -o $SMA84_LOG/research.json -w 'research %{http_code}\n' -X POST $SMA84_URL/public/v1/research -H "Authorization: $KEY" -H 'Content-Type: application/json' -d @$SMA84_LOG/items.json
