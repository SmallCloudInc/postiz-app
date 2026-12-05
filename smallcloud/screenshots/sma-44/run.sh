#!/usr/bin/env bash
# Exercises the SMA-44 routes against the throwaway local backend.
cd "$(dirname "$0")"
INT=$INTEGRATION_ID
B=http://localhost:3999/public/v1/reviews
H=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
summ() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(JSON.stringify(j.posts?j.posts.map(p=>({postId:p.postId,status:p.status,slot:p.plannedSlot,sel:p.selectedVariant,variants:p.variants,original:p.originalText,state:p.state,publishDate:p.publishDate,stats:p.latestStats,statsAt:p.statsUpdatedAt})):j,null,0))})"; }

echo "## 1 no API key"; curl -s -w " HTTP %{http_code}\n" $B
echo "## 2 plan-day: ET slot without offset + UTC slot"
curl -s "${H[@]}" $B/plan-day -d "{\"posts\":[{\"integrationId\":\"$INT\",\"slot\":\"2026-12-08T09:30:00\",\"variants\":{\"A\":\"Hook A one\",\"B\":\"Hook B one\",\"C\":\"Hook C one\"},\"selectedVariant\":\"B\"},{\"integrationId\":\"$INT\",\"slot\":\"2026-12-08T20:00:00Z\",\"variants\":{\"A\":\"Hook A two\"}}]}" | tee plan1.json; echo
P1=$(node -p "require('./plan1.json').posts[0].postId")
echo "## 3 get-review for 2026-12-08 ET"; curl -s "${H[@]}" "$B?date=2026-12-08" | summ
echo "## 4 re-plan the first post (same id, new slot with -05:00, variant C)"
curl -s "${H[@]}" $B/plan-day -d "{\"posts\":[{\"postId\":\"$P1\",\"integrationId\":\"$INT\",\"slot\":\"2026-12-08T10:00:00-05:00\",\"variants\":{\"A\":\"New A\",\"C\":\"New C\"},\"selectedVariant\":\"C\"}]}"; echo
echo "## 5 ingest-stats: two readings for P1 (sent newest first), one unknown id"
curl -s "${H[@]}" $B/ingest-stats -d "{\"stats\":[{\"postId\":\"$P1\",\"metrics\":{\"impressions\":250,\"likes\":9},\"capturedAt\":\"2026-12-08T18:00:00Z\"},{\"postId\":\"$P1\",\"metrics\":{\"impressions\":100,\"likes\":3},\"capturedAt\":\"2026-12-08T16:00:00Z\"},{\"postId\":\"nope\",\"metrics\":{\"likes\":1}}]}"; echo
echo "## 6 bad metrics / empty postId"; curl -s "${H[@]}" $B/ingest-stats -d "{\"stats\":[{\"postId\":\"\",\"metrics\":{\"likes\":\"lots\"}}]}"; echo
echo "## 7 get-review status=planned after re-plan + stats"; curl -s "${H[@]}" "$B?date=2026-12-08&status=planned" | summ
echo "## 8 variant selected but empty"; curl -s "${H[@]}" $B/plan-day -d "{\"posts\":[{\"integrationId\":\"$INT\",\"slot\":\"2026-12-08T09:30:00\",\"variants\":{\"A\":\"x\"},\"selectedVariant\":\"B\"}]}"; echo
echo "## 9 bad timezone"; curl -s "${H[@]}" "$B?timezone=Mars/Base"; echo
echo "$P1" > p1.txt
