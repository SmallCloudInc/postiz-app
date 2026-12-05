#!/usr/bin/env bash
# Exercises SMA-60 (planned review drafts stay off the calendar) against a
# throwaway local backend on :3960 (its own Postgres/Redis/Temporal, no
# orchestrator worker, so nothing can publish). Needs AUTH (session JWT),
# API_KEY, P1..P4 (the plan-day post ids: planned, edited, flagged, revising),
# U1 (a plain UI draft with no review row) and PSQL (runs SQL on the database).
U=http://localhost:3960
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY")
WEEK='startDate=2026-12-07T05:00:00Z&endDate=2026-12-14T04:59:59Z'
rows() { $PSQL -Atc "select p.id, p.state, coalesce(r.status, '(no review)'), left(p.content, 40) from \"Post\" p left join \"PostReview\" r on r.\"postId\" = p.id where p.\"deletedAt\" is null order by p.\"publishDate\""; }
ids() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);const p=j.posts||j.p||[];console.log(p.map(x=>(x.id||x.i)+' '+(x.state||x.s)).sort().join('\\n')||'(none)')})"; }

echo "## 1 the posts: four plan-day drafts (planned, edited, flagged, revising) and one UI draft"
rows

echo "## 2 calendar week (GET /posts, what week/day/month render): only the UI draft"
curl -s "${S[@]}" "$U/posts?$WEEK" | ids
echo "## 3 list view (GET /posts/list?state=draft and all): only the UI draft"
curl -s "${S[@]}" "$U/posts/list?state=draft" | ids
curl -s "${S[@]}" "$U/posts/list" | ids
echo "## 4 public API list (GET /public/v1/posts, postiz-drafts): unchanged, all five"
curl -s "${K[@]}" "$U/public/v1/posts?$WEEK" | ids
echo "## 5 a hidden post still opens: editor (GET /posts/:id) and preview (GET /public/posts/:id)"
curl -s -o /dev/null -w "editor  $P1 HTTP %{http_code}\n" "${S[@]}" "$U/posts/$P1"
curl -s -o /dev/null -w "preview $P1 HTTP %{http_code}\n" "$U/public/posts/$P1"
echo "## 6 the board still has all four cards"
curl -s "${S[@]}" "$U/reviews?date=2026-12-08&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const c of j.posts||j.cards||[])console.log(c.postId||c.id, c.status)})"

echo "## 7 P4 approved on the board (status approved, still a draft): it shows on the calendar"
$PSQL -qc "update \"PostReview\" set status='approved' where \"postId\"='$P4'"
curl -s "${S[@]}" "$U/posts?$WEEK" | ids

echo "## 8 Approve day: P1, P2, P4 scheduled (QUEUE); P3 flagged stays a hidden draft"
curl -s -X POST "${S[@]}" $U/reviews/approve-day -d '{"date":"2026-12-08","timezone":"America/Toronto"}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const k of ['scheduled','refused','alreadyScheduled'])for(const p of j[k]||[])console.log(k.padEnd(16),p.postId,p.reason||'')})"
rows
echo "calendar week:"; curl -s "${S[@]}" "$U/posts?$WEEK" | ids
echo "list (all):"; curl -s "${S[@]}" "$U/posts/list" | ids

echo "## 9 nothing was deleted by hiding: post count by state"
$PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state order by state"
