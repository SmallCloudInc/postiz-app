#!/usr/bin/env bash
# SMA-66 on the throwaway stack (env.sh, setup.sh): ingest-stats for
# published posts that have no review card. Needs API_KEY.
U=http://localhost:3966
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
P="docker exec sma66-postgres psql -U sma66 -d sma66 -At -c"
show() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch(e){console.log(s)}})"; }
ingest() { curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" $U/public/v1/reviews/ingest-stats -d "$1"; }
# the response without each post's whole history, which the cards show anyway
brief() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const [b,c]=s.split('\nHTTP ');const j=JSON.parse(b);for(const p of j.posts||[])p.statsHistory=(p.statsHistory||[]).length+' snapshots';console.log(JSON.stringify(j,null,1));console.log('HTTP '+c.trim())})"; }
cards() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('date',j.date,j.timezone,j.boardUrl);for(const p of j.posts){console.log(JSON.stringify({postId:p.postId,status:p.status,state:p.state,backfilled:p.backfilled,plannedSlot:p.plannedSlot,text:p.approvedText??p.variants[p.selectedVariant],variants:p.variants,releaseURL:p.releaseURL,takingOff:p.takingOff,latestStats:p.latestStats,statsUpdatedAtET:p.statsUpdatedAtET,windows:Object.fromEntries(Object.entries(p.statsWindows).map(([w,e])=>[w,e&&e.capturedAtET+' '+JSON.stringify(e.metrics)])),history:(p.statsHistory||[]).length+' snapshots'}))}})"; }
board() { curl -s "${K[@]}" "$U/public/v1/reviews?date=$1&timezone=America/Toronto" | cards; }
posts() { $P "select p.id, p.state, p.\"publishDate\", md5(p.content), p.\"updatedAt\", coalesce(r.status,'(no card)') from \"Post\" p left join \"PostReview\" r on r.\"postId\"=p.id where p.id like 'sma66-%' order by p.id"; }

echo "## 0 the posts (id | state | publishDate | md5(content) | updatedAt | card status)"
posts | tee /tmp/sma66-posts-before.txt

echo; echo "## 1 get_review for Fri Nov 20 ET before any stats: no cards"
board 2026-11-20

echo; echo "## 2 ingest-stats: two published posts with no card, a thread reply, a draft, a queued post, a deleted post, an unknown id"
ingest '{"stats":[
 {"postId":"sma66-old1","metrics":{"impressions":310,"likes":12,"replies":2,"reposts":1},"capturedAt":"2026-11-20T16:05:00Z"},
 {"postId":"sma66-old1","metrics":{"impressions":1840,"likes":61,"replies":7,"reposts":5,"bookmarks":9,"verifiedImpressions":1210},"capturedAt":"2026-11-21T15:30:00Z"},
 {"postId":"sma66-old2","metrics":{"impressions":95,"likes":4}},
 {"postId":"sma66-old2b","metrics":{"impressions":40,"likes":1}},
 {"postId":"sma66-draft","metrics":{"impressions":1}},
 {"postId":"sma66-queued","metrics":{"impressions":1}},
 {"postId":"sma66-gone","metrics":{"impressions":1}},
 {"postId":"does-not-exist","metrics":{"impressions":1}}]}' | brief

echo; echo "## 3 the posts themselves did not change (text, state, date, updatedAt); only the two cards were added"
posts | tee /tmp/sma66-posts-after.txt
diff <(cut -d'|' -f1-5 /tmp/sma66-posts-before.txt) <(cut -d'|' -f1-5 /tmp/sma66-posts-after.txt) && echo "post rows identical"

echo; echo "## 4 get_review for Fri Nov 20 ET: the backfilled cards, at their publish time, with their stats and windows (times in ET)"
board 2026-11-20

echo; echo "## 5 a later 7d snapshot for sma66-old1: stored on the same card, nothing backfilled again"
ingest '{"stats":[{"postId":"sma66-old1","metrics":{"impressions":2950,"likes":88,"replies":9,"reposts":7,"bookmarks":14},"capturedAt":"2026-11-27T16:00:00Z"}]}' | brief
board 2026-11-20

echo; echo "## 6 canonical metric names still apply: an alias for a published post without a card is a 422, and no card is made"
ingest '{"stats":[{"postId":"sma66-old3","metrics":{"impression_count":500,"like_count":3}}]}'
$P "select count(*) || ' cards for sma66-old3' from \"PostReview\" where \"postId\"='sma66-old3'"

echo; echo "## 7 a backfilled card can't be planned again (it is scheduled, the post is published)"
curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" $U/public/v1/reviews/plan-day -d '{"posts":[{"postId":"sma66-old1","integrationId":"sma66-x","slot":"2026-12-20T10:00","timezone":"America/Toronto","variants":{"A":"Rewritten"}}]}'
$P "select \"postId\", status, \"plannedSlot\", card from \"PostReview\" where \"postId\"='sma66-old1'"

echo; echo "## 8 a post planned on the board as before: ingest updates it and backfills nothing"
PLAN=$(curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d '{"posts":[{"integrationId":"sma66-x","slot":"2026-12-20T09:00","timezone":"America/Toronto","variants":{"A":"Planned on the board"}}]}')
P1=$(echo "$PLAN" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).posts[0].postId))")
$P "update \"Post\" set state='PUBLISHED', \"publishDate\"='2026-11-21T14:00:00Z', \"releaseId\"='1991000000000000006', \"releaseURL\"='https://x.com/sma66local/status/1991000000000000006' where id='$P1';
    update \"PostReview\" set status='scheduled', \"plannedSlot\"='2026-11-21T14:00:00Z' where \"postId\"='$P1';" >/dev/null
ingest "{\"stats\":[{\"postId\":\"$P1\",\"metrics\":{\"impressions\":120,\"likes\":5}}]}" | brief
