#!/usr/bin/env bash
# SMA-75 growth-desk API on the qa stack (GROWTH_DESK_INTEGRATION_ID=qa-x-viper).
U=http://localhost:4906/api; KEY=$(cat /tmp/qa-desk-log/key); A=$(grep -P '\tauth\t' /tmp/qa-desk-log/cookies.txt | cut -f7)
P="docker exec qa-postgres psql -U qa -d qa -At -c"
D=$(TZ=America/New_York date -d '+2 days' +%F); MON=$(TZ=America/New_York date -d 'last monday' +%F)
k(){ curl -s -w ' [%{http_code}]' -H "Authorization: $KEY" -H 'Content-Type: application/json' "$@"; echo; }
item(){ echo "{\"kind\":\"post\",\"date\":\"$D\",\"topic\":\"T$1\",\"sourceUrl\":\"https://x.com/a/status/19910000000000$1\",\"sourcePostId\":\"19910000000000$1\",\"authorHandle\":\"a\",\"whyFits\":\"fits\"$2}"; }
echo "== push twice (idempotent)"; k -X POST $U/public/v1/research -d "[$(item 01)]" | cut -c1-90; k -X POST $U/public/v1/research -d "[$(item 01)]" | grep -o '"result":"[a-z]*"\|\[[0-9]*\]$'
echo "== rows for 0101: $($P "select count(*) from \"ResearchItem\" where \"sourcePostId\"='1991000000000001'")"
echo "== another channel refused (@hirecrew_app)"; k -X POST $U/public/v1/research -d "[$(item 02 ',"integrationId":"qa-x-hire"')]" | cut -c1-200
echo "== unknown field / text field refused"; k -X POST $U/public/v1/research -d "[$(item 03 ',"mood":"happy"'),$(item 04 ',"text":"a full draft"')]" | cut -c1-300
echo "== concurrent duplicate"; for i in 1 2 3; do k -X POST $U/public/v1/research -d "[$(item 05)]" >/tmp/qa-desk-log/c$i & done; wait; cat /tmp/qa-desk-log/c1 /tmp/qa-desk-log/c2 /tmp/qa-desk-log/c3 | grep -o '"result":"[a-z]*"\|\[[0-9]*\]$' | tr '\n' ' '; echo; echo "rows: $($P "select count(*) from \"ResearchItem\" where \"sourcePostId\"='1991000000000005'")"
echo "== cap 15 post items/day"; ITEMS=$(for i in $(seq 10 25); do item $i; done | paste -sd,); k -X POST $U/public/v1/research -d "[$ITEMS]" | cut -c1-200
echo "== weekly: push refuses verified*"; k -X PUT $U/public/v1/weekly-reviews/$MON -d '{"payload":{"x":1},"verifiedImpressions":5}' | cut -c1-160
echo "== session sets verified, then API push keeps it"; curl -s -o /dev/null -w 'session PUT verified [%{http_code}]\n' -X PUT -H "auth: $A" -H 'Content-Type: application/json' $U/weekly-reviews/$MON/verified -d '{"verifiedImpressions":123456,"verifiedFollowers":789}'
k -X PUT $U/public/v1/weekly-reviews/$MON -d '{"payload":{"summary":"re-push"}}' | cut -c1-80; k $U/public/v1/weekly-reviews/$MON | grep -o '"verified[A-Za-z]*":[^,]*' | tr '\n' ' '; echo
echo "== session read used by Research/Replies pages"; curl -s -H "auth: $A" "$U/research?date=$D&kind=post" | head -c 150; echo
echo "== API key cannot reach session route"; curl -s -o /dev/null -w '[%{http_code}]\n' -H "Authorization: $KEY" "$U/research?date=$D"
