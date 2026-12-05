#!/usr/bin/env bash
# Exercises SMA-57 against the throwaway local backend on :3957 (setup.sh).
# Needs API_KEY and P1..P4: four plan-day drafts. Step 0 moves them to Thu
# Dec 3 ET in the DB and writes what PostsRepository.updatePost writes when a
# post publishes (state PUBLISHED, releaseId = the X status id, releaseURL):
# P1 and P2 published, P3 published with its release still being resolved
# (releaseId 'missing'), P4 still a draft.
U=http://localhost:3957
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
P="docker exec sma57-postgres psql -U sma57 -d sma57 -At -c"
ingest() { curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" $U/public/v1/reviews/ingest-stats -d "$1"; }
# one line per card: the release fields, latest stats and windows, and how
# many snapshots its history holds
cards() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const p of j.posts){const h=p.statsHistory||[];console.log(JSON.stringify({postId:p.postId,state:p.state,releaseURL:p.releaseURL,releaseId:p.releaseId,latestStats:p.latestStats,statsUpdatedAtET:p.statsUpdatedAtET,windows:Object.fromEntries(Object.entries(p.statsWindows).map(([w,e])=>[w,e&&e.capturedAtET+' '+JSON.stringify(e.metrics)])),history:h.length+' snapshots'+(h.length?', '+h[0].capturedAt+' .. '+h[h.length-1].capturedAt:'')}))}})"; }
board() { curl -s "${K[@]}" "$U/public/v1/reviews?date=2026-12-03&timezone=America/Toronto" | cards; }

echo "## 0 fixtures: move the cards to Thu Dec 3 ET, publish P1 and P2, P3 published with its release unresolved, P4 a draft"
for x in "$P1 2026-12-03T14:00:00Z PUBLISHED 1996001000000000001 https://twitter.com/sma57local/status/1996001000000000001" \
         "$P2 2026-12-03T18:00:00Z PUBLISHED 1996001000000000002 https://x.com/sma57local/status/1996001000000000002" \
         "$P3 2026-12-03T21:00:00Z PUBLISHED missing NULL" \
         "$P4 2026-12-04T00:00:00Z DRAFT NULL NULL"; do
  set -- $x
  rid=$([ "$4" = NULL ] && echo NULL || echo "'$4'"); url=$([ "$5" = NULL ] && echo NULL || echo "'$5'")
  $P "update \"Post\" set \"publishDate\"='$2', state='$3', \"releaseId\"=$rid, \"releaseURL\"=$url where id='$1';
      update \"PostReview\" set \"plannedSlot\"='$2', status='scheduled', \"latestStats\"=null, \"statsHistory\"=null, \"statsUpdatedAt\"=null, \"takingOff\"=false where \"postId\"='$1';" >/dev/null
done
$P "update \"PostReview\" set status='planned' where \"postId\"='$P4';" >/dev/null

echo "## 1 get_review before any stats: release fields only on P1 and P2"
board

echo "## 2 aliases and an unknown name: one 422 listing every problem"
ingest "{\"stats\":[
 {\"postId\":\"$P1\",\"metrics\":{\"impressions\":700,\"likes\":30}},
 {\"postId\":\"$P1\",\"metrics\":{\"impression_count\":700,\"retweets\":4}},
 {\"postId\":\"$P2\",\"metrics\":{\"impressions\":400,\"saves\":3}}]}"
echo "## 2b a negative count is refused by the request check (400)"
ingest "{\"stats\":[{\"postId\":\"$P2\",\"metrics\":{\"impressions\":400,\"likes\":-1}}]}"
echo "## 3 nothing was stored, not even the valid first item"
board | grep "$P1"

echo "## 4 P1: 1h10 and 24h30 after publishing, then 60 snapshots every 10 minutes from 26h on; capturedAt with an offset is stored in UTC"
ingest "{\"stats\":[
 {\"postId\":\"$P1\",\"metrics\":{\"impressions\":700,\"likes\":30,\"replies\":4,\"reposts\":6,\"quotes\":1,\"bookmarks\":5,\"profile_clicks\":12},\"capturedAt\":\"2026-12-03T10:10:00-05:00\"},
 {\"postId\":\"$P1\",\"metrics\":{\"impressions\":5200,\"likes\":180,\"replies\":22,\"reposts\":40,\"quotes\":6,\"bookmarks\":31,\"profile_clicks\":70},\"capturedAt\":\"2026-12-04T14:30:00Z\"}]}" | head -c 300; echo
many=$(node -e "const a=[];for(let i=0;i<60;i++)a.push({postId:process.argv[1],metrics:{impressions:6000+i*10,likes:200+i},capturedAt:new Date(Date.UTC(2026,11,4,16,0)+i*600000).toISOString()});console.log(JSON.stringify({stats:a}))" "$P1")
ingest "$many" | tail -1
echo "## 5 the 1h and 24h snapshots outlast the cap: 48 newest + the 2 window snapshots"
board | grep "$P1"

echo "## 6 the same capturedAt sent again replaces that snapshot, it isn't stored twice"
ingest "{\"stats\":[{\"postId\":\"$P1\",\"metrics\":{\"impressions\":6600,\"likes\":262},\"capturedAt\":\"2026-12-05T01:50:00Z\"}]}" | tail -1
board | grep "$P1"

echo "## 7 P2: public metrics, then a verifiedImpressions figure pushed on its own; public impressions are never copied into it"
ingest "{\"stats\":[
 {\"postId\":\"$P2\",\"metrics\":{\"impressions\":1200,\"likes\":30,\"replies\":5,\"reposts\":7,\"quotes\":2,\"bookmarks\":4,\"profile_clicks\":15},\"capturedAt\":\"2026-12-03T19:10:00Z\"},
 {\"postId\":\"$P2\",\"metrics\":{\"verifiedImpressions\":4200},\"capturedAt\":\"2026-12-04T19:00:00Z\"}]}" | head -1 | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(JSON.stringify({updated:j.updated,notFound:j.notFound}));for(const p of j.posts)console.log(JSON.stringify(p))})"

echo "## 8 P3 (release unresolved) and P4 (draft) take stats; neither has release fields; an unknown post is notFound"
ingest "{\"stats\":[
 {\"postId\":\"$P3\",\"metrics\":{\"impressions\":90}},
 {\"postId\":\"$P4\",\"metrics\":{\"impressions\":0}},
 {\"postId\":\"no-such-post\",\"metrics\":{\"impressions\":1}}]}" | head -1 | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('notFound',JSON.stringify(j.notFound));for(const p of j.posts)console.log(p.postId,p.state,'releaseURL',p.releaseURL,'releaseId',p.releaseId)})"

echo "## 9 the board's day after all of it"
board
