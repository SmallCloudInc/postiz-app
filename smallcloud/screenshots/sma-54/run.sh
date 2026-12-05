#!/usr/bin/env bash
# Exercises SMA-54 (plan-day refuses bad input with one 422 listing every
# problem, and writes nothing) against a throwaway local backend on :3954
# (its own Postgres/Redis/Temporal, no orchestrator worker, so nothing can
# publish). Needs API_KEY, X (an X integration), LI (a LinkedIn integration),
# Q (a post that is QUEUE, scheduled on the board) and PSQL (runs SQL).
B=http://localhost:3954/public/v1/reviews
H=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
count() { $PSQL -Atc "select (select count(*) from \"Post\" where \"deletedAt\" is null) || ' posts, ' || (select count(*) from \"PostReview\") || ' reviews'"; }
pretty() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const [b,c]=s.split('\n#HTTP ');try{console.log(JSON.stringify(JSON.parse(b),null,2))}catch(e){console.log(b)};console.log('HTTP',c.trim())})"; }
post() { curl -s -w "\n#HTTP %{http_code}" "${H[@]}" $B/plan-day -d "$1" | pretty; }

echo "## 0 before: $(count)"

echo "## 1 five posts, every one with problems except posts[3]:"
echo "##   [0] X, slot in the past (Dec 4 9:00 ET) and a link in A and B"
echo "##   [1] a post that is QUEUE/scheduled, variant C selected but not sent"
echo "##   [2] an integration that doesn't exist and a slot that isn't a date"
echo "##   [3] fine on its own"
echo "##   [4] the same postId as [1]"
post "{\"posts\":[
 {\"integrationId\":\"$X\",\"slot\":\"2026-12-04T09:00:00\",\"variants\":{\"A\":\"Read this https://example.com/a\",\"B\":\"or www.example.org\"}},
 {\"postId\":\"$Q\",\"integrationId\":\"$LI\",\"slot\":\"2026-12-09T10:00:00\",\"variants\":{\"A\":\"Hook A\"},\"selectedVariant\":\"C\"},
 {\"integrationId\":\"nope\",\"slot\":\"tomorrow at 9\",\"variants\":{\"A\":\"Hook A\"}},
 {\"integrationId\":\"$LI\",\"slot\":\"2026-12-09T11:00:00\",\"variants\":{\"A\":\"A fine post\"}},
 {\"postId\":\"$Q\",\"integrationId\":\"$LI\",\"slot\":\"2026-12-09T12:00:00Z\",\"variants\":{\"A\":\"Hook A\"}}
]}"
echo "## after the refusal (nothing written, [3] included): $(count)"

echo "## 2 unknown timezone, a past UTC slot and a slot that isn't a date: all listed"
post "{\"timezone\":\"Mars/Base\",\"posts\":[{\"integrationId\":\"$LI\",\"slot\":\"2026-12-01T15:00:00Z\",\"variants\":{\"A\":\"Hook\"}},{\"integrationId\":\"$LI\",\"slot\":\"next week\",\"variants\":{\"A\":\"Hook\"}}]}"

echo "## 3 a request that doesn't match the DTO (no slot) is still the global ValidationPipe's 400, listing every field"
post "{\"posts\":[{\"integrationId\":\"$LI\",\"variants\":{}}]}"

echo "## 4 the same day, fixed: planned as before (201)"
post "{\"posts\":[{\"integrationId\":\"$X\",\"slot\":\"2026-12-09T09:00:00\",\"variants\":{\"A\":\"Read this, no link\"}},{\"integrationId\":\"$LI\",\"slot\":\"2026-12-09T11:00:00\",\"variants\":{\"A\":\"A fine post\"}}]}"
echo "## after: $(count)"
