#!/usr/bin/env bash
# Exercises SMA-50 against a throwaway local backend on :3950 (its own
# Postgres/Redis/Temporal in sma50-* containers, no orchestrator worker, so
# nothing can publish). Needs API_KEY, AUTH (session JWT) and B1..B4, P1..P4:
# eight plan-day posts moved into the past in the DB (B1..B4 baseline posts
# Nov 28 to Dec 2, P1..P3 published on Thu Dec 3 ET, P4 a planned draft).
U=http://localhost:3950
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
S=(-H "auth: $AUTH")
ingest() { curl -s "${K[@]}" $U/public/v1/reviews/ingest-stats -d "$1"; echo; }
cards() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const p of j.posts)console.log(JSON.stringify({postId:p.postId,state:p.state,takingOff:p.takingOff,latestStats:p.latestStats,statsWindows:p.statsWindows}))})"; }

echo "## 1 baseline stats: public impressions 300, 400, 500, 600 (median 450)"
ingest "{\"stats\":[
 {\"postId\":\"$B1\",\"metrics\":{\"impressions\":300,\"likes\":8,\"replies\":1,\"reposts\":2,\"quotes\":0,\"bookmarks\":1,\"profile_clicks\":3},\"capturedAt\":\"2026-11-29T14:00:00Z\"},
 {\"postId\":\"$B2\",\"metrics\":{\"impressions\":400,\"likes\":10,\"replies\":2,\"reposts\":1,\"quotes\":1,\"bookmarks\":0,\"profile_clicks\":4},\"capturedAt\":\"2026-12-01T15:00:00Z\"},
 {\"postId\":\"$B3\",\"metrics\":{\"impressions\":500,\"likes\":14,\"replies\":3,\"reposts\":2,\"quotes\":0,\"bookmarks\":2,\"profile_clicks\":5},\"capturedAt\":\"2026-12-02T16:00:00Z\"},
 {\"postId\":\"$B4\",\"metrics\":{\"impressions\":600,\"likes\":9},\"capturedAt\":\"2026-12-03T17:00:00Z\"}]}"

echo "## 2 P1 at 1h05 and 3h after publishing: 1500 public impressions within 24h, >= 2x 450 -> taking off"
ingest "{\"stats\":[
 {\"postId\":\"$P1\",\"metrics\":{\"impressions\":700,\"likes\":30,\"replies\":4,\"reposts\":6,\"quotes\":1,\"bookmarks\":5,\"profile_clicks\":12},\"capturedAt\":\"2026-12-03T15:05:00Z\"},
 {\"postId\":\"$P1\",\"metrics\":{\"impressions\":1500,\"likes\":64,\"replies\":9,\"reposts\":14,\"quotes\":3,\"bookmarks\":11,\"profile_clicks\":27},\"capturedAt\":\"2026-12-03T17:00:00Z\"}]}"

echo "## 3 P2 at 1h10 and 25h: 1200 >= 900 but the newest snapshot is after 24h -> not taking off; verifiedImpressions sent separately"
ingest "{\"stats\":[
 {\"postId\":\"$P2\",\"metrics\":{\"impressions\":400,\"likes\":12,\"replies\":2,\"reposts\":3,\"quotes\":0,\"bookmarks\":1,\"profile_clicks\":6},\"capturedAt\":\"2026-12-03T19:10:00Z\"},
 {\"postId\":\"$P2\",\"metrics\":{\"impressions\":1200,\"likes\":30,\"replies\":5,\"reposts\":7,\"quotes\":2,\"bookmarks\":4,\"profile_clicks\":15,\"verifiedImpressions\":4200},\"capturedAt\":\"2026-12-04T19:00:00Z\"}]}"

echo "## 4 the board's day (session GET /reviews), Thu Dec 3 ET"
curl -s "${S[@]}" "$U/reviews?date=2026-12-03&timezone=America/Toronto" | cards
echo "## 5 the same day on the API key route (GET /public/v1/reviews): same fields"
curl -s "${K[@]}" "$U/public/v1/reviews?date=2026-12-03&timezone=America/Toronto" | cards

echo "## 6 winners for the 7 days ending Dec 3 ET (session GET /reviews/winners)"
curl -s "${S[@]}" "$U/reviews/winners?date=2026-12-03&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j.from,'to',j.to,j.days+' days');for(const p of j.posts)console.log(p.postId,'impressions',p.impressions,'engagements',p.engagements,'takingOff',p.takingOff)})"
echo "## 7 winners on the API key route: not there"
curl -s -o /dev/null -w "HTTP %{http_code}\n" "${K[@]}" "$U/public/v1/reviews/winners?date=2026-12-03"
echo "## 8 winners with a bad days value"
curl -s "${S[@]}" "$U/reviews/winners?date=2026-12-03&days=90"; echo

echo "## 9 sticky: a later P1 snapshot outside 24h keeps the flag"
ingest "{\"stats\":[{\"postId\":\"$P1\",\"metrics\":{\"impressions\":2600,\"likes\":90},\"capturedAt\":\"2026-12-04T20:00:00Z\"}]}"
curl -s "${S[@]}" "$U/reviews?date=2026-12-03&timezone=America/Toronto" | cards | grep "$P1"

echo "## 10 the history cap (48) keeps each window's snapshot: 50 more P2 snapshots, 10 minutes apart from Dec 5 06:30Z"
STATS=$(node -e "const a=[];for(let i=0;i<50;i++)a.push({postId:process.argv[1],metrics:{impressions:1300+i,likes:31},capturedAt:new Date(Date.UTC(2026,11,5,6,30)+i*600000).toISOString()});console.log(JSON.stringify({stats:a}))" "$P2")
ingest "$STATS"
curl -s "${S[@]}" "$U/reviews?date=2026-12-03&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const p=JSON.parse(s).posts.find(p=>p.postId===process.argv[1]);console.log(JSON.stringify({latestStats:p.latestStats,windows:Object.fromEntries(Object.entries(p.statsWindows).map(([k,v])=>[k,v&&v.capturedAt]))}))})" "$P2"
echo "stored history length: $($PSQL -c "select json_array_length(\"statsHistory\"::json) from \"PostReview\" where \"postId\"='$P2'")"
