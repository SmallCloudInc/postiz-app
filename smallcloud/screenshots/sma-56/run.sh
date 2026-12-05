#!/usr/bin/env bash
# Exercises SMA-56 against a throwaway local backend on :3956 (its own
# Postgres/Redis/Temporal in sma56-* containers, no orchestrator worker, so
# nothing can publish). Needs API_KEY, ORG and DB (the sma56 Postgres URL);
# the org has two fake channels, sma56-x (X) and sma56-li (LinkedIn).
# Every slot is on Tue 2026-12-08 in America/Toronto (ET).
U=http://localhost:3956
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
sql() { psql "$DB" -Atc "$1"; }
plan() { curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" $U/public/v1/reviews/plan-day -d "$1"; }
day() { curl -s "${K[@]}" "$U/public/v1/reviews?date=$1&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j.date,j.timezone,j.posts.length+' cards');for(const p of j.posts)console.log(' ',p.postId,p.integrationId,p.plannedSlot,p.status,p.state,JSON.stringify(p.variants.A))})"; }
id() { sql "select r.\"postId\" from \"PostReview\" r join \"Post\" p on p.id=r.\"postId\" where p.\"integrationId\"='$1' and r.\"plannedSlot\"='$2' and p.\"deletedAt\" is null"; }

sql "delete from \"PostReview\" where \"organizationId\"='$ORG'; delete from \"Post\" where \"organizationId\"='$ORG'" >/dev/null

echo "## 1 plan Tue Dec 8 ET: X 9:30, X 13:00, LinkedIn 9:30 (same time, other channel), X 15:00, X 20:00 (8 PM ET = 01:00 UTC on Dec 9)"
plan '{"timezone":"America/Toronto","posts":[
 {"integrationId":"sma56-x","slot":"2026-12-08T09:30","variants":{"A":"A: morning X post."}},
 {"integrationId":"sma56-x","slot":"2026-12-08T13:00","variants":{"A":"B: lunch X post."}},
 {"integrationId":"sma56-li","slot":"2026-12-08T09:30","variants":{"A":"C: morning LinkedIn post."}},
 {"integrationId":"sma56-x","slot":"2026-12-08T15:00","variants":{"A":"E: afternoon X post."}},
 {"integrationId":"sma56-x","slot":"2026-12-08T20:00","variants":{"A":"D: evening X post."}}]}'
A=$(id sma56-x '2026-12-08 14:30'); B=$(id sma56-x '2026-12-08 18:00'); C=$(id sma56-li '2026-12-08 14:30'); E=$(id sma56-x '2026-12-08 20:00'); D=$(id sma56-x '2026-12-09 01:00')
echo "A=$A B=$B C=$C D=$D E=$E"

echo "## 2 the same X 9:30 post again, without postId: refused, no second card"
plan '{"timezone":"America/Toronto","posts":[{"integrationId":"sma56-x","slot":"2026-12-08T09:30","variants":{"A":"A again."}}]}'
echo "X 9:30 cards: $(sql "select count(*) from \"PostReview\" where \"plannedSlot\"='2026-12-08 14:30' and \"postId\" in (select id from \"Post\" where \"integrationId\"='sma56-x' and \"deletedAt\" is null)")"

echo "## 3 two new posts in one request, same slot and channel: refused"
plan '{"timezone":"America/Toronto","posts":[
 {"integrationId":"sma56-li","slot":"2026-12-08T17:00","variants":{"A":"one"}},
 {"integrationId":"sma56-li","slot":"2026-12-08T17:00","variants":{"A":"two"}}]}'

echo "## 4 the X 9:30 post again with postId A: upserted, same id"
plan "{\"timezone\":\"America/Toronto\",\"posts\":[{\"postId\":\"$A\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"A: morning X post, take 2.\"}}]}"

echo "## 4b B re-planned with its postId into A's slot (X 9:30): refused, A stays"
plan "{\"timezone\":\"America/Toronto\",\"posts\":[{\"postId\":\"$B\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"B moved\"}}]}"

echo "## 5 get_review by ET date: Dec 8 has the 8 PM ET card (01:00 UTC Dec 9); Dec 9 doesn't"
day 2026-12-08
day 2026-12-09

echo "## 6 B approved, C revising, E scheduled (set in the DB as the board would)"
sql "update \"PostReview\" set status='approved' where \"postId\"='$B'; update \"PostReview\" set status='revising' where \"postId\"='$C'; update \"PostReview\" set status='scheduled' where \"postId\"='$E'; update \"Post\" set state='QUEUE' where id='$E'" >/dev/null

echo "## 7 replace the day with a post off the day: refused, nothing written"
plan "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"2026-12-08\",\"posts\":[{\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-09T09:30\",\"variants\":{\"A\":\"wrong day\"}}]}"

echo "## 8 replace the day with a new post in approved B's slot: refused, B stays"
plan "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"2026-12-08\",\"posts\":[{\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T13:00\",\"variants\":{\"A\":\"over B\"}}]}"

echo "## 9 replace the day with A (updated) and a new X 11:00 post F: D removed; B, C, E skipped"
plan "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"2026-12-08\",\"posts\":[
 {\"postId\":\"$A\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"A: morning X post, take 3.\"}},
 {\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T11:00\",\"variants\":{\"A\":\"F: late morning X post.\"}}]}"
F=$(id sma56-x '2026-12-08 16:00'); echo "F=$F"
echo "D in the DB: $(sql "select state, \"deletedAt\" is not null as deleted, (select count(*) from \"PostReview\" where \"postId\"='$D') as cards from \"Post\" where id='$D'")"
day 2026-12-08

echo "## 10 replace the day again with the same request: idempotent, nothing new"
plan "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"2026-12-08\",\"posts\":[
 {\"postId\":\"$A\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"A: morning X post, take 3.\"}},
 {\"postId\":\"$F\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T11:00\",\"variants\":{\"A\":\"F: late morning X post.\"}}]}"
echo "cards on Dec 8: $(sql "select count(*) from \"PostReview\" r join \"Post\" p on p.id=r.\"postId\" where p.\"deletedAt\" is null and r.\"organizationId\"='$ORG'")"

echo "## 11 remove: approved B, revising C, scheduled E, an unknown id, and A while also planning A: all refused"
plan "{\"timezone\":\"America/Toronto\",\"remove\":[\"$B\",\"$C\",\"$E\",\"nope\",\"$A\"],\"posts\":[{\"postId\":\"$A\",\"integrationId\":\"sma56-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"A\"}}]}"

echo "## 12 remove planned F, no posts: removed (draft deleted, card gone)"
plan "{\"timezone\":\"America/Toronto\",\"remove\":[\"$F\"]}"
echo "F in the DB: $(sql "select state, \"deletedAt\" is not null as deleted, (select count(*) from \"PostReview\" where \"postId\"='$F') as cards from \"Post\" where id='$F'")"

echo "## 13 nothing to do: refused"
plan '{"posts":[]}'

echo "## 14 delete draft A in Postiz (DELETE /public/v1/posts/:id): its card goes with it"
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X DELETE "${K[@]}" $U/public/v1/posts/$A
echo "A in the DB: $(sql "select state, \"deletedAt\" is not null as deleted, (select count(*) from \"PostReview\" where \"postId\"='$A') as cards from \"Post\" where id='$A'")"

echo "## 15 delete scheduled E in Postiz: card row kept (stats), left out of get_review"
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X DELETE "${K[@]}" $U/public/v1/posts/$E
echo "E in the DB: $(sql "select state, \"deletedAt\" is not null as deleted, (select count(*) from \"PostReview\" where \"postId\"='$E') as cards from \"Post\" where id='$E'")"
day 2026-12-08
