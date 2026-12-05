#!/usr/bin/env bash
# Exercises SMA-52 Approve day against a throwaway local backend on :3952
# (STRIP_LINKS_FROM_X_POSTS=true, its own Temporal, no orchestrator running, so
# nothing can publish). Needs AUTH (session JWT), API_KEY, X_INT (an X
# integration id), LI_INT (a LinkedIn integration id) and PSQL (a command that
# runs SQL on the throwaway database).
U=http://localhost:3952
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
code() { curl -s -w " HTTP %{http_code}\n" "$@"; }
rows() { $PSQL -Atc "select p.id, p.state, to_char((p.\"publishDate\" at time zone 'UTC') at time zone 'America/Toronto', 'YYYY-MM-DD HH24:MI') || ' ET', r.status, left(p.content, 40) from \"Post\" p join \"PostReview\" r on r.\"postId\" = p.id where p.\"deletedAt\" is null and p.\"parentPostId\" is null order by p.\"publishDate\""; }
pretty() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const k of ['scheduled','refused','alreadyScheduled'])for(const p of j[k]||[])console.log(k.padEnd(16),JSON.stringify(p))})"; }

echo "## 1 plan-day (API key): six posts on 2026-12-08 ET"
curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[
{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T09:30:00\",\"variants\":{\"A\":\"P1 planned, untouched: most teams have a review problem.\"}},
{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T13:00:00\",\"variants\":{\"A\":\"P2 will be edited inline.\"}},
{\"integrationId\":\"$LI_INT\",\"slot\":\"2026-12-08T17:00:00\",\"variants\":{\"A\":\"P3 LinkedIn, gets a link.\"}},
{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T18:00:00\",\"variants\":{\"A\":\"P4 will be flagged.\"}},
{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T19:00:00\",\"variants\":{\"A\":\"P5 gets a thread reply.\"}},
{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T20:00:00\",\"variants\":{\"A\":\"P6 approved.\"}}]}" > plan.json
id() { node -p "require('./plan.json').posts[$1].postId"; }
P1=$(id 0); P2=$(id 1); P3=$(id 2); P4=$(id 3); P5=$(id 4); P6=$(id 5)

echo "## 2 set up the cards: P2 edited inline, P3 edited with a link (LinkedIn allows it), P4 flagged, P5 thread reply, P6 approved"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"P2 edited inline on the board."}'
code -X PUT "${S[@]}" $U/reviews/$P3/text -d '{"content":"P3 LinkedIn: read it at https://example.com/board"}'
$PSQL -qc "update \"PostReview\" set status='flagged' where \"postId\"='$P4'"
$PSQL -qc "insert into \"Post\" (id, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"parentPostId\", state, \"updatedAt\") select 'sma52-reply', \"publishDate\", \"organizationId\", \"integrationId\", 'reply', \"group\", id, 'DRAFT', now() from \"Post\" where id='$P5'"
$PSQL -qc "update \"PostReview\" set status='approved' where \"postId\"='$P6'"
rows

echo "## 3 the API key can't approve: no public route, and the session route refuses it"
code -X POST "${K[@]}" $U/public/v1/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}'
code -X POST -H "Content-Type: application/json" -H "Authorization: $API_KEY" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}'
code -X POST -H "Content-Type: application/json" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}'
echo "nothing changed:"; $PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state"

echo "## 4 bad input"
code -X POST "${S[@]}" $U/reviews/approve-day -d '{}'
code -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"Mars/Base"}'

echo "## 4b dry run (the confirm step): the same verdicts, nothing written"
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto","dryRun":true}' | pretty
$PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state"
$PSQL -Atc "select status, count(*) from \"PostReview\" group by status order by status"

echo "## 5 Approve day (session), twice at the same time"
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}' > a1.json &
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}' > a2.json &
wait
echo "first:"; pretty < a1.json
echo "second:"; pretty < a2.json
echo "## 6 the posts after it: P1, P2, P6 QUEUE at their slots, the others still DRAFT"
rows

echo "## 7 a workflow waits for each QUEUE post (no worker runs here, nothing published)"
for p in $P1 $P2 $P6 $P3; do echo "$p: $(docker exec sma52-temporal temporal workflow list --query "WorkflowId='post_$p'" -o json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s||'[]');console.log(j.length?j.map(w=>w.status).join(','):'no workflow')})")"; done

echo "## 8 press again later: the scheduled ones are reported as before, unchanged"
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}' | pretty

echo "## 9 today: a card 1 minute away and one already past are refused"
NOW1=$(node -p "new Date(Date.now()+60000).toISOString()"); PAST=$(node -p "new Date(Date.now()-3600000).toISOString()")
curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"posts\":[{\"integrationId\":\"$X_INT\",\"slot\":\"$NOW1\",\"variants\":{\"A\":\"P7 one minute away.\"}},{\"integrationId\":\"$X_INT\",\"slot\":\"$PAST\",\"variants\":{\"A\":\"P8 an hour ago.\"}}]}" > /dev/null
TODAY=$(TZ=America/Toronto date +%F)
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d "{\"date\":\"$TODAY\",\"timezone\":\"America/Toronto\"}" | pretty

echo "## 10 a day more than 92 days ahead is refused"
curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"$X_INT\",\"slot\":\"2027-03-15T10:00:00\",\"variants\":{\"A\":\"P9 too far ahead.\"}}]}" > /dev/null
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2027-03-15","timezone":"America/Toronto"}' | pretty

echo "## 11 states at the end"
$PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state order by state"
$PSQL -Atc "select status, count(*) from \"PostReview\" group by status order by status"
$PSQL -qc "delete from \"Post\" where id='sma52-reply'"
