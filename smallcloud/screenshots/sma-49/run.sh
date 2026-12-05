#!/usr/bin/env bash
# Exercises the SMA-49 move route against a throwaway local backend on :3949.
# Needs AUTH (session JWT), API_KEY, X_INT (an X integration id) and PSQL (a
# command that runs SQL on the throwaway database).
U=http://localhost:3949
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
code() { curl -s -w " HTTP %{http_code}\n" "$@"; }
row() { $PSQL -Atc "select p.id, p.state, p.\"publishDate\", r.\"plannedSlot\", r.status from \"Post\" p join \"PostReview\" r on r.\"postId\" = p.id where p.id = '$1'"; }

echo "## 1 plan-day (API key): three X posts on 2026-12-08 ET (9:30, 13:00, 17:00)"
curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T09:30:00\",\"variants\":{\"A\":\"Most teams don't have a scheduling problem, they have a review problem.\",\"B\":\"We cut our daily post review from 40 minutes to 5.\"}},{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T13:00:00\",\"variants\":{\"A\":\"Drafts are cheap. Review is where the time goes.\"}},{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T17:00:00\",\"variants\":{\"A\":\"Six posts a day, three hooks each, reviewed in one place.\"}}]}" > plan.json
P1=$(node -p "require('./plan.json').posts[0].postId")
P2=$(node -p "require('./plan.json').posts[1].postId")
P3=$(node -p "require('./plan.json').posts[2].postId")
row $P1; row $P2; row $P3

echo "## 2 move P1 from 9:30 to 15:30 ET (UTC slot, as the board sends it)"
code -X PUT "${S[@]}" $U/reviews/$P1/slot -d '{"slot":"2026-12-08T20:30:00.000Z","timezone":"America/Toronto"}'
echo "## 3 P1: still DRAFT and planned, publishDate and plannedSlot both 20:30 UTC"
row $P1

echo "## 4 a slot without an offset is read in the timezone: P2 13:00 -> 11:15 ET"
code -X PUT "${S[@]}" $U/reviews/$P2/slot -d '{"slot":"2026-12-08T11:15:00","timezone":"America/Toronto"}'
row $P2

echo "## 5 another day is refused (v1 is same day only)"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"2026-12-09T15:00:00.000Z","timezone":"America/Toronto"}'
echo "## 6 a slot that has passed is refused"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"2020-01-01T15:00:00.000Z","timezone":"America/Toronto"}'
echo "## 7 a bad slot is refused"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"not a date"}'
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{}'
echo "## 8 unknown post"
code -X PUT "${S[@]}" $U/reviews/nope/slot -d '{"slot":"2026-12-08T20:30:00.000Z","timezone":"America/Toronto"}'

echo "## 9 queued post is refused (state set to QUEUE in the DB for this check), nothing changes"
$PSQL -qc "update \"Post\" set state='QUEUE' where id='$P3'"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"2026-12-08T21:00:00.000Z","timezone":"America/Toronto"}'
row $P3
$PSQL -qc "update \"Post\" set state='DRAFT' where id='$P3'"

echo "## 10 a post with a thread reply is refused"
$PSQL -qc "insert into \"Post\" (id, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"parentPostId\", state, \"updatedAt\") select 'sma49-reply', \"publishDate\", \"organizationId\", \"integrationId\", 'reply', \"group\", id, 'DRAFT', now() from \"Post\" where id='$P3'"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"2026-12-08T21:00:00.000Z","timezone":"America/Toronto"}'
$PSQL -qc "delete from \"Post\" where id='sma49-reply'"

echo "## 11 an edited review moves and stays edited (status set in the DB for this check)"
$PSQL -qc "update \"PostReview\" set status='edited' where \"postId\"='$P3'"
code -X PUT "${S[@]}" $U/reviews/$P3/slot -d '{"slot":"2026-12-08T23:45:00.000Z","timezone":"America/Toronto"}'
row $P3
$PSQL -qc "update \"PostReview\" set status='planned' where \"postId\"='$P3'"

echo "## 12 no session / API key only: 401, and no public move route"
code -X PUT -H "Content-Type: application/json" $U/reviews/$P3/slot -d '{"slot":"2026-12-08T21:00:00.000Z"}'
code -X PUT "${K[@]}" $U/public/v1/reviews/$P3/slot -d '{"slot":"2026-12-08T21:00:00.000Z"}'

echo "## 13 get-review (API key) returns the moved slots, in order"
curl -s "${K[@]}" "$U/public/v1/reviews?date=2026-12-08&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const p of j.posts)console.log(JSON.stringify({postId:p.postId,status:p.status,state:p.state,plannedSlot:p.plannedSlot,publishDate:p.publishDate}))})"

echo "## 14 nothing was queued or published"
$PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state"
