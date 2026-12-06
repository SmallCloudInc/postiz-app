#!/usr/bin/env bash
# The SMA-101 run on the throwaway stack (up.sh), frontend on :4291. Posts are
# rows seeded as already published: nothing is published or scheduled. Writes
# run.txt and the screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
exec > >(tee run.txt) 2>&1
T="docker exec sma101-temporal temporal --address 127.0.0.1:7233"
A() { agent-browser --session sma101-run "$@"; }
shot() { A open $SMA101_FRONT$1 >/dev/null; A wait 7000 >/dev/null; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null
  echo "$1 banner: $(A eval "[...document.querySelectorAll('[role=alert]')].map(e=>e.innerText.replace(/\\n/g,' | ')).filter(Boolean).join(' / ') || 'none'")"
  echo "$1 light: $(A eval "!document.body.classList.contains('dark')")"
  A screenshot "$PWD/$2" >/dev/null; }
got() { docker logs sma101-receiver 2>&1 | sed 's/^/   /'; }
due() { curl -s -H "Authorization: $KEY" "$SMA101_URL/public/v1/reviews/range?from=$(TZ=America/Toronto date -d '-9 days' +%F)&to=$(TZ=America/Toronto date +%F)" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const c of JSON.parse(s).posts)console.log('  ',c.postId,'overdue:',c.statsDue?Object.entries(c.statsDue).filter(([,w])=>w.overdue).map(([k])=>k).join(',')||'none':'statsDue null','| latestStats',JSON.stringify(c.latestStats),'| 1h window',JSON.stringify(c.statsWindows['1h']?.metrics??null))})"; }
wake() { curl -s -w ' HTTP %{http_code}\n' -X POST -H "Authorization: $KEY" "$SMA101_URL/public/v1/reviews/$1/stats-wake$2"; }
ingest() { curl -s -o /dev/null -w "ingest $1 HTTP %{http_code}\n" -X POST -H "Authorization: $KEY" -H 'Content-Type: application/json' $SMA101_URL/public/v1/reviews/ingest-stats -d "{\"stats\":[{\"postId\":\"$1\",\"metrics\":{\"impressions\":420,\"likes\":7}}]}"; }

echo "# SMA-101 run $(date -u +%FT%TZ)"
curl -s -o /dev/null -w 'register %{http_code}\n' -X POST $SMA101_URL/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"sma101@example.com","password":"sma101-local-only-1","company":"SMA101","provider":"LOCAL","datesToAvoid":[]}'
$PG 'update "User" set activated = true;' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;'); KEY=$($PG 'select "apiKey" from "Organization" limit 1;')
$PG "insert into \"Integration\" (id,\"internalId\",\"organizationId\",name,\"providerIdentifier\",type,token,profile,\"tokenExpiration\",\"updatedAt\") values ('sma101-x','sma101-x-i','$ORG','Desk Tester','x','social','fake:fake','sma101local',now()+interval '1 year',now());" >/dev/null
# id, when it published, state, text
seed() { $PG "insert into \"Post\" (id,state,\"publishDate\",\"organizationId\",\"integrationId\",content,\"group\",\"releaseId\",\"releaseURL\",\"updatedAt\") values ('$1','$3','$2','$ORG','sma101-x','<p>$4</p>','g-$1',$([ $3 = PUBLISHED ] && echo "'1996$1','https://twitter.com/sma101local/status/1996$1'" || echo null,null),now());
  insert into \"PostReview\" (id,\"postId\",\"organizationId\",variants,\"originalText\",status,\"plannedSlot\",\"updatedAt\") values ('r-$1','$1','$ORG','{\"A\":\"$4\"}','$4','$([ $3 = PUBLISHED ] && echo scheduled || echo planned)','$2',now());" >/dev/null; }
at() { date -u -d "$1" +%FT%T.000Z; }
P1=$(at '-23 hours -55 minutes')
seed p1 $P1 PUBLISHED 'Its 1h wake got a 401'
seed p2 $(at '-5 hours') PUBLISHED 'No stats after five hours'
seed p3 $(at '-10 minutes') PUBLISHED 'Just published, stats not due yet'
seed p4 $(at '-20 minutes') DRAFT 'Still a draft'

echo; echo "## 1 The live bug: p1's workflow on the OLD worker (.40, no bearer). Its 1h window gets 401 six times; then it sleeps until 24h"
$T workflow start --type reviewStatsWorkflow --task-queue main --workflow-id review-stats_p1 --input "{\"postId\":\"p1\",\"publishedAt\":\"$P1\"}" >/dev/null
for i in $(seq 1 60); do [ "$(docker logs sma101-receiver 2>&1 | grep -c ' 401 ')" -ge 6 ] && break; sleep 2; done; sleep 3
got; due

echo; echo "## 2 The same sleeping run, worker replaced by this branch with the token"
./orchestrator.sh new

echo; echo "## 3 The banner, signed in as sma101@example.com, light mode"
A set viewport 1440 900 >/dev/null; A open $SMA101_FRONT/auth/login >/dev/null; A wait 6000 >/dev/null; A cookies set mode light --url $SMA101_FRONT >/dev/null
A fill "input[name=email]" sma101@example.com >/dev/null; A fill "input[name=password]" sma101-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 8000 >/dev/null
shot /review 1-board-overdue.png; shot /insights 2-insights-overdue.png

echo "-- an open Approve day preview (dry run) is dropped when a banner link changes the day:"
A open $SMA101_FRONT/review >/dev/null; A wait 6000 >/dev/null
confirm() { A eval "document.querySelectorAll('button').length + ' buttons, confirm step: ' + /Cancel/.test([...document.querySelectorAll('button')].map(b=>b.innerText).join())"; }
A find role button click --name "Approve day" >/dev/null; A wait 2500 >/dev/null; echo "   before: $(confirm)"
A eval "[...document.querySelectorAll('[role=alert] a')].at(-1).click()" >/dev/null; A wait 4000 >/dev/null; echo "   after: $(A get url) $(confirm)"

echo; echo "## 4 p1's 24h timer fires on the new worker: the missed 1h goes out once more, then 24h, both 200"
for i in $(seq 1 180); do docker logs sma101-receiver 2>&1 | grep -q '200 review-stats:p1:24h' && break; sleep 2; done
got; docker logs sma101-orchestrator 2>&1 | grep 'Review stats' | sed 's/^/   worker: /'
docker logs sma101-orchestrator 2>&1 | grep -ci 'nondeterminis' | sed 's/^/   nondeterminism errors: /'
$T workflow describe -w review-stats_p1 -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('   run status',JSON.parse(s).workflowExecutionInfo.status))"

echo; echo "## 5 Manual route: p2 1h; a draft, an unknown post and a bad window are refused"
wake p2 '?window=1h'; wake p4 '?window=1h'; wake nope '?window=1h'; wake p2 '?window=2h'
echo "-- receiver stopped:"; docker stop -t 1 sma101-receiver >/dev/null; wake p2 '?window=1h'; docker start sma101-receiver >/dev/null
docker logs sma101-backend 2>&1 | grep 'Review stats wake FAILED' | sed 's/^/   backend: /'

echo; echo "## 6 A delivered wake alone clears nothing; ingest-stats does"
due; ingest p1; ingest p2; due
shot /review 3-board-cleared.png; shot /insights 4-insights-cleared.png
A close >/dev/null
echo; echo "## X calls logged by the fake (start-ups and the guard's own probes only)"
grep -v '"preload"' $SMA101_LOG/x-calls.log
