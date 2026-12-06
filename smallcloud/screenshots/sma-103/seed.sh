#!/usr/bin/env bash
# Seeds the SMA-103 stack: one throwaway user through the real register route,
# the desk's channel sma103-x (a fake X channel, token fake:fake) and five post
# ideas and one reply item for today (ET), pushed with the org's API key. The target ids are
# snowflakes made from the age each thread should have; ...404 is a deleted
# post for the fake X.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=$SMA103_LOG/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $SMA103_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma103@example.com","password":"sma103-local-only-1","company":"SMA103 Desk","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true, name = '"'"'Desk Tester'"'"';' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('sma103-x','sma103-x-internal','$ORG','Desk Tester','x','social','fake:fake','viper_fx',false,false,false,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
grep -P '\tauth\t' $J | cut -f7 > $SMA103_LOG/auth
KEY=$($PG 'select "apiKey" from "Organization" limit 1;'); echo "$KEY" > $SMA103_LOG/key
python3 - "$(TZ=America/Toronto date +%F)" > $SMA103_LOG/items.json <<'P'
import json,sys,time
rows=[('adak',48200,95,'111','How teams decide which AI drafts ship','He runs a review board for exactly this.','The "no" count from the review board'),
('jreyes',9100,80,'222','Posting calendars vs a queue','He replaced his calendar with a queue.','The Queue page'),
('goneposter',3300,50,'404','Why scheduled posts need jitter','He built the 3 to 18 minute jitter.',''),
('lenap',700,200,'666','One card format for every draft','Small account, good question.','')]
def sid(age,tail): return str(((int(time.time()*1000)-age*60000-1288834974657)<<22)//1000*1000+int(tail))
out=[]
for h,f,age,tail,topic,why,mat in rows:
    i=sid(age,tail)
    out.append(dict(kind='post',date=sys.argv[1],topic=topic,sourceUrl=f'https://x.com/{h}/status/{i}',sourcePostId=i,authorHandle=h,authorFollowers=f,metrics=dict(likes=f//40,replies=f//900),medianMultiple=4.2,whyFits=why,**(dict(material=mat) if mat else {})))
# not an X post: no Reply on its card
out.append(dict(kind='post',date=sys.argv[1],topic='What keeping a fork in sync costs',sourceUrl='https://blog.example.com/fork-costs',sourcePostId='fork-costs',authorHandle='miao',whyFits='He maintains a fork.'))
i=sid(35,'777')
out.append(dict(kind='reply',date=sys.argv[1],threadUrl=f'https://x.com/samdev/status/{i}',targetPostId=i,authorHandle='samdev',whyFits='Wants examples of agents with a human step.',pointer='Name the one step he never automates.'))
print(json.dumps(out[::-1]))
P
curl -s -o $SMA103_LOG/research.json -w 'research %{http_code}\n' -X POST $SMA103_URL/public/v1/research -H "Authorization: $KEY" -H 'Content-Type: application/json' -d @$SMA103_LOG/items.json
