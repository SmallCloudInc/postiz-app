#!/usr/bin/env bash
# SMA-75 on the throwaway stack (env.sh, setup.sh): the growth desk's research
# and weekly review routes, called as Social calls them (API key) and as the
# Research, Replies and Weekly pages call them (a signed-in session). Needs
# API_KEY, OTHER_API_KEY and AUTH from setup.sh.
U=http://localhost:3985
P="docker exec sma75-postgres psql -U sma75 -d sma75 -At -c"
D1=2026-12-07
D2=2026-12-08
WEEK=2026-11-30
# api METHOD PATH [BODY]: the API key; ses: the session; other: another org's key
call() { local h="$1" m="$2" p="$3" b="$4"; curl -s -w "\nHTTP %{http_code}\n" -X "$m" -H "$h" -H "Content-Type: application/json" "$U$p" ${b:+-d "$b"}; }
api() { call "Authorization: $API_KEY" "$@"; }
ses() { call "auth: $AUTH" "$@"; }
other() { call "Authorization: $OTHER_API_KEY" "$@"; }
body() { sed '$d'; }
code() { tail -1; }
rows() { $P "select md5(string_agg(t::text, '' order by t::text)) || ' (' || count(*) || ' rows)' from (select * from \"ResearchItem\") t"; }
# n post items on day $1, ids from $2
posts() { node -e '
const [day, from, n] = process.argv.slice(1);
console.log(JSON.stringify(Array.from({ length: +n }, (_, i) => ({
  kind: "post", date: day, integrationId: "sma75-viperfx",
  topic: `Topic ${+from + i}`, sourceUrl: `https://x.com/someone/status/${+from + i}`,
  sourcePostId: String(+from + i), authorHandle: "someone", authorFollowers: 12000,
  metrics: { impressions: 54000, likes: 900 }, medianMultiple: 4.5, formatShape: "numbered list",
  whyFits: "Same build-in-public angle as his week", material: "SMA-75 schema PR",
  suggestedType: "build_log", suggestedSlot: `${day}T09:30:00-05:00` }))));' "$@"; }
replies() { node -e '
const [day, from, n] = process.argv.slice(1);
console.log(JSON.stringify(Array.from({ length: +n }, (_, i) => ({
  kind: "reply", date: day, threadUrl: `https://x.com/builder/status/${+from + i}`,
  targetPostId: String(+from + i), authorHandle: "builder", authorFollowers: 30000,
  replyCount: 12, ageMinutes: 40, whyFits: "He has shipped the same thing",
  pointer: "Share the number from his own launch" }))));' "$@"; }

echo "## 1 push 3 post items and 2 reply items for $D1"
REQ=$(node -e 'console.log(JSON.stringify([...JSON.parse(process.argv[1]), ...JSON.parse(process.argv[2])]))' "$(posts $D1 1000 3)" "$(replies $D1 2000 2)")
api POST /public/v1/research "$REQ" | tee /tmp/sma75-push1.txt | body | jq -c '{items: [.items[] | {result, id, kind, date, status, sourcePostId, targetPostId}], skipped}'
tail -1 /tmp/sma75-push1.txt
echo "one item in full:"; body < /tmp/sma75-push1.txt | jq '.items[0]'
rows > /tmp/sma75-rows1.txt; echo "ResearchItem: $(cat /tmp/sma75-rows1.txt)"

echo; echo "## 2 the same request again: same ids, every item unchanged, the rows identical"
api POST /public/v1/research "$REQ" | tee /tmp/sma75-push2.txt | body | jq -c '[.items[] | .result] , .skipped'
diff <(body < /tmp/sma75-push1.txt | jq '[.items[].id]') <(body < /tmp/sma75-push2.txt | jq '[.items[].id]') && echo "same ids"
rows > /tmp/sma75-rows2.txt; echo "ResearchItem: $(cat /tmp/sma75-rows2.txt)"
diff /tmp/sma75-rows1.txt /tmp/sma75-rows2.txt && echo "every row identical (updatedAt included)"

echo; echo "## 3 a new item: 10 identical pushes at the same moment give one row"
ONE=$(posts $D2 3000 1)
for i in $(seq 1 10); do api POST /public/v1/research "$ONE" > /tmp/sma75-conc-$i.txt & done; wait
for i in $(seq 1 10); do echo "$(tail -1 /tmp/sma75-conc-$i.txt) $(body < /tmp/sma75-conc-$i.txt | jq -r '.items[0].result + " " + .items[0].id')"; done | sort | uniq -c
echo "rows for sourcePostId 3000: $($P "select count(*) from \"ResearchItem\" where \"sourcePostId\" = '3000'")"
echo "-- the index itself: a second row for the same org, kind, source post and day"
$P "insert into \"ResearchItem\" (id, \"organizationId\", \"integrationId\", kind, \"boardDate\", \"sourcePostId\", payload, \"updatedAt\")
    select 'sma75-dup', \"organizationId\", \"integrationId\", kind, \"boardDate\", \"sourcePostId\", payload, now() from \"ResearchItem\" where \"sourcePostId\" = '3000'" 2>&1

echo; echo "## 4 caps: 15 post and 8 reply items an ET day, in one transaction"
echo "-- 13 more posts on $D2 (it has 1): 14, fine"
api POST /public/v1/research "$(posts $D2 3001 13)" | body | jq -c '{created: [.items[] | select(.result == "created")] | length}'
echo "-- 2 more posts on $D2 would make 16: refused, nothing written"
rows > /tmp/sma75-rows3.txt
api POST /public/v1/research "$(posts $D2 3100 2)" | tee /tmp/sma75-cap.txt | body | jq -c .; tail -1 /tmp/sma75-cap.txt
rows | diff /tmp/sma75-rows3.txt - && echo "rows identical"
echo "-- 9 replies on $D2: refused"
api POST /public/v1/research "$(replies $D2 4000 9)" | body | jq -c .message
echo "-- two pushes at the same moment, 1 post each, on $D2 (14 now, cap 15): one passes, the other is refused"
api POST /public/v1/research "$(posts $D2 3200 1)" > /tmp/sma75-race-a.txt & api POST /public/v1/research "$(posts $D2 3300 1)" > /tmp/sma75-race-b.txt & wait
for f in /tmp/sma75-race-a.txt /tmp/sma75-race-b.txt; do echo "$(tail -1 $f) $(body < $f | jq -c 'if .items then [.items[].result] else .message end')"; done
echo "post items on $D2: $($P "select count(*) from \"ResearchItem\" where \"boardDate\" = '$D2' and kind = 'post'")"

echo; echo "## 5 refusals: one request with a problem in every item, one 422 listing them all, nothing written"
rows > /tmp/sma75-rows4.txt
BAD=$(node -e '
const ok = JSON.parse(process.argv[1])[0];
const reply = JSON.parse(process.argv[2])[0];
console.log(JSON.stringify([
  { ...ok, sourcePostId: "5001", text: "the whole post he would write" },
  { ...reply, targetPostId: "5002", targetText: "their post", draft: "my reply" },
  { ...ok, sourcePostId: "5003", mood: "upbeat", whyFits: "x".repeat(501) },
  { ...ok, sourcePostId: "5004", date: "2026-02-30" },
  { ...ok, sourcePostId: "5005", date: "2026-12-01" },
  { ...ok, sourcePostId: "5006", integrationId: "sma75-hirecrew" },
  { ...ok, sourcePostId: "5007", metrics: { impressions: -1, "bad name": 3 }, medianMultiple: "4x" },
  { ...ok, sourcePostId: "5008", material: "m".repeat(1001), authorHandle: "@someone" },
  { ...ok, sourcePostId: "5009", kind: "thread" },
  { ...reply, targetPostId: "5010", pointer: undefined },
  { ...ok, sourcePostId: "5001" },
]));' "$(posts $D1 0 1)" "$(replies $D1 0 1)")
api POST /public/v1/research "$BAD" | tee /tmp/sma75-bad.txt | body | jq '.message'; tail -1 /tmp/sma75-bad.txt
rows | diff /tmp/sma75-rows4.txt - && echo "rows identical"
echo "-- not an array, an empty array, 51 items"
api POST /public/v1/research '{"kind":"post"}' | body | jq -c .message
api POST /public/v1/research '[]' | body | jq -c .message
api POST /public/v1/research "$(posts 2026-12-20 6000 51)" | body | jq -c .message

echo; echo "## 6 read: GET /public/v1/research with filters, and its pages"
api GET "/public/v1/research?date=$D1" | body | jq -c '{n: (.items | length), kinds: [.items[].kind] | group_by(.) | map({(.[0]): length}) | add, nextCursor}'
api GET "/public/v1/research?date=$D1&kind=reply" | body | jq -c '[.items[] | {kind, targetPostId, pointer}]'
echo "-- 5 more days of 15 posts and 8 replies (115 + the 31 above): pages of 100"
for d in 10 11 12 13 14; do api POST /public/v1/research "$(node -e 'console.log(JSON.stringify([...JSON.parse(process.argv[1]), ...JSON.parse(process.argv[2])]))' "$(posts 2026-12-$d ${d}000 15)" "$(replies 2026-12-$d ${d}500 8)")" | tail -1; done | sort | uniq -c
C=""; N=0; IDS=/tmp/sma75-ids.txt; : > $IDS
while :; do R=$(api GET "/public/v1/research${C:+?cursor=$C}" | body); N=$((N+1)); echo "$R" | jq -r '.items[].id' >> $IDS; echo "page $N: $(echo "$R" | jq -c '{items: (.items | length), first: .items[0].date, last: .items[-1].date, next: (.nextCursor != null)}')"; C=$(echo "$R" | jq -r '.nextCursor // empty'); [ -z "$C" ] && break; done
echo "ids read: $(wc -l < $IDS), distinct: $(sort -u $IDS | wc -l), in the table: $($P 'select count(*) from "ResearchItem"')"
api GET "/public/v1/research?cursor=bm90LWEtY3Vyc29y" | body | jq -c .message
api GET "/public/v1/research?status=gone" | body | jq -c .message

echo; echo "## 7 one item: read, change, use, delete"
ID=$(body < /tmp/sma75-push1.txt | jq -r '.items[0].id'); RID=$(body < /tmp/sma75-push1.txt | jq -r '.items[3].id'); DID=$(body < /tmp/sma75-push1.txt | jq -r '.items[2].id')
api GET /public/v1/research/$ID | body | jq -c '{id, kind, date, status, topic, whyFits}'
echo "-- PATCH its fields while new"
api PATCH /public/v1/research/$ID '{"whyFits":"Sharper reason","medianMultiple":6,"material":null}' | body | jq -c '{status, whyFits, medianMultiple, material}'
echo "-- PATCH a text field, an unknown field, its source post and its day: one 422"
api PATCH /public/v1/research/$ID '{"text":"a post","mood":"x","sourcePostId":"9","date":"2026-12-09"}' | body | jq -c .message
echo "-- mark it used, with the post it became"
api PATCH /public/v1/research/$ID '{"status":"used","usedPostId":"sma75-draft"}' | body | jq -c '{status, usedPostId}'
api PATCH /public/v1/research/$ID '{"status":"used","usedPostId":"not-a-post"}' | body | jq -c .message
echo "-- a used item's fields can't change, and it can't be deleted"
api PATCH /public/v1/research/$ID '{"whyFits":"again"}' | body | jq -c .message
api DELETE /public/v1/research/$ID | body | jq -c .message
echo "-- re-pushing the used item: skipped, unchanged"
api POST /public/v1/research "$(posts $D1 1000 1)" | body | jq -c '{items: [.items[].result], skipped}'
echo "-- a new item of a day that has passed (written as stored, Dec 5) can still be changed and decided"
$P "insert into \"ResearchItem\" (id, \"organizationId\", \"integrationId\", kind, \"boardDate\", \"sourcePostId\", payload, \"updatedAt\")
    select 'sma75-past', \"organizationId\", \"integrationId\", kind, '2026-12-05', '8000', payload, now() from \"ResearchItem\" where id = '$DID'" >/dev/null
api PATCH /public/v1/research/sma75-past '{"whyFits":"Still worth it"}' | body | jq -c '{date, status, whyFits}'
api PATCH /public/v1/research/sma75-past '{"status":"dismissed"}' | body | jq -c '{date, status}'
echo "-- delete a new item"
api DELETE /public/v1/research/$DID | body | jq -c .; api GET /public/v1/research/$DID | body | jq -c .message
echo "-- the other organization's API key: refused, the desk channel isn't one of its channels"
other GET /public/v1/research/$RID | body | jq -c .message
other POST /public/v1/research "$(posts $D1 7000 1)" | body | jq -c .message

echo; echo "## 8 session routes (the Research and Replies pages): read and decide"
ses GET "/research?date=$D1&kind=reply" | body | jq -c '[.items[] | {id, kind, status, pointer}]'
ses PATCH /research/$RID '{"status":"dismissed"}' | body | jq -c '{id, kind, status, usedPostId}'
ses GET /research/$RID | body | jq -c '{id, status}'
echo "-- an unknown status (the DTO): 400"
ses PATCH /research/$RID '{"status":"archived"}' | tail -1
echo "-- Social re-pushes the dismissed reply: skipped"
api POST /public/v1/research "$(replies $D1 2000 1)" | body | jq -c '{items, skipped}'
echo "-- the API key can't undo his decision"
api PATCH /public/v1/research/$RID '{"status":"new"}' | body | jq -c .message
echo "-- he undoes it: new again, and Social can update it"
ses PATCH /research/$RID '{"status":"new"}' | body | jq -c '{status}'
api POST /public/v1/research "$(replies $D1 2000 1 | jq -c '.[0].pointer = "A better angle" | [.[0]]')" | body | jq -c '{items: [.items[] | {result, pointer}], skipped}'
echo "-- without a session: 401/403"
curl -s -o /dev/null -w "HTTP %{http_code}\n" $U/research

echo; echo "## 9 weekly review for the week of $WEEK"
echo "-- Social pushes the payload"
api PUT /public/v1/weekly-reviews/$WEEK '{"payload":{"impressions":182000,"followers":2140,"winners":["1000"],"notes":"Build logs did best"}}' | body | jq -c .
echo "-- he enters the verified figures on the Weekly page (session)"
echo "   (the API key can't reach the verified box: no such public route, and the session route needs a session)"
api PUT /public/v1/weekly-reviews/$WEEK/verified '{"verifiedImpressions":1}' | tail -1
api PUT /weekly-reviews/$WEEK/verified '{"verifiedImpressions":1}' | tail -1
ses PUT /weekly-reviews/$WEEK/verified '{"verifiedImpressions":201345,"verifiedFollowers":2188,"verifiedAsOf":"2026-12-06T05:00:00Z"}' | body | jq -c '{verifiedImpressions, verifiedFollowers, verifiedAsOf, payload}'
echo "-- Social pushes the week again: payload replaced, verified figures kept"
api PUT /public/v1/weekly-reviews/$WEEK '{"payload":{"impressions":190000,"followers":2150}}' | body | jq -c '{payload, verifiedImpressions, verifiedFollowers, verifiedAsOf}'
echo "-- and reads them back for its pace toward 500K"
api GET /public/v1/weekly-reviews/$WEEK | body | jq -c '{weekStart, payload, verifiedImpressions, verifiedFollowers, verifiedAsOf}'
echo "-- the API can't set or clear the verified figures, and other problems: one 422"
api PUT /public/v1/weekly-reviews/$WEEK '{"payload":{},"verifiedImpressions":0,"verifiedFollowers":null,"extra":1}' | body | jq -c .message
api PUT /public/v1/weekly-reviews/$WEEK '{"payload":[1,2]}' | body | jq -c .message
api PUT /public/v1/weekly-reviews/2026-12-01 '{"payload":{}}' | body | jq -c .message
api PUT /public/v1/weekly-reviews/$WEEK "{\"payload\":{\"big\":\"$(head -c 64001 /dev/zero | tr '\0' a)\"}}" | body | jq -c .message
api PUT /public/v1/weekly-reviews/$WEEK '{"payload":{},"integrationId":"sma75-hirecrew"}' | body | jq -c .message
echo "-- the verified figures are unchanged after the refusals"
ses GET /weekly-reviews/$WEEK | body | jq -c '{verifiedImpressions, verifiedFollowers, verifiedAsOf}'
api GET /public/v1/weekly-reviews/2026-11-23 | body | jq -c .
ses PUT /weekly-reviews/$WEEK/verified '{"verifiedImpressions":-5}' | tail -1
ses PUT /weekly-reviews/$WEEK/verified '{"verifiedImpressions":1,"verifiedAsOf":"2030-01-01T00:00:00Z"}' | body | jq -c .message

echo; echo "## 10 the tables as stored"
$P "select kind, \"boardDate\", status, count(*) from \"ResearchItem\" group by 1, 2, 3 order by 2, 1, 3"
$P "select \"weekStart\", \"verifiedImpressions\", \"verifiedFollowers\", \"verifiedAsOf\", left(payload, 60) from \"WeeklyReview\""
