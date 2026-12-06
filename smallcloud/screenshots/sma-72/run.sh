#!/usr/bin/env bash
# SMA-72 on the throwaway stack (env.sh, setup.sh): GET
# /public/v1/reviews/range, read-only reads of up to 62 ET days. Needs API_KEY.
D=$(cd "$(dirname "$0")" && pwd)
U=http://localhost:3972
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
P="docker exec sma72-postgres psql -U sma72 -d sma72 -At -c"
range() { curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" "$U/public/v1/reviews/range?$1"; }
# every row of both card tables, to show a read wrote nothing
snapshot() { $P "select md5(string_agg(t::text, '' order by t::text)) from (select * from \"PostReview\") t" ; $P "select md5(string_agg(t::text, '' order by t::text)) from (select * from \"Post\") t"; }

echo "## 0 backfill the post published before the board (SMA-66), so the range has a backfilled card"
curl -s "${K[@]}" $U/public/v1/reviews/ingest-stats -d '{"stats":[{"postId":"sma72-old","metrics":{"impressions":4200,"likes":77},"capturedAt":"2026-11-04T17:00:00Z"}]}' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(JSON.stringify({updated:j.updated,backfilled:j.backfilled,notFound:j.notFound}))})"
snapshot > /tmp/sma72-before.txt

echo; echo "## 1 refusals: each is a 422 and writes nothing"
for q in "from=2026-10-01&to=2026-12-05" "from=2026-12-05&to=2026-12-01" "from=2026-02-30&to=2026-03-01" "from=2026-12-1&to=2026-12-05" "from=2026-12-01&to=2026-12-05&cursor=bm90LWEtY3Vyc29y"; do
  echo "-- $q"; range "$q"
done
echo "-- kind=tweets (an unknown kind, refused by validation)"; range "from=2026-12-01&to=2026-12-05&kind=tweets" | tail -c 200; echo

echo; echo "## 2 the whole 62 days (Oct 5 to Dec 5 ET), page by page, checked card by card against get_review"
node "$D/check.mjs" "$U" "$API_KEY" 2026-10-05 2026-12-05

echo; echo "## 3 kind=post and kind=reply: only that kind, in the same pages"
node "$D/check.mjs" "$U" "$API_KEY" 2026-11-29 2026-12-05 post
node "$D/check.mjs" "$U" "$API_KEY" 2026-11-29 2026-12-05 reply

echo; echo "## 4 Dec 1 to Dec 5 ET in full: an edited card, a failed one, a queued one, a draft; the deleted post (sma72-1202-3) is left out"
range "from=2026-12-01&to=2026-12-05" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const [b,c]=s.split('\nHTTP ');const j=JSON.parse(b);console.log(JSON.stringify({from:j.from,to:j.to,timezone:j.timezone,kind:j.kind,nextCursor:j.nextCursor,posts:j.posts.length,replies:j.replies.length}));for(const p of j.posts)console.log(JSON.stringify({postId:p.postId,boardDate:p.boardDate,plannedSlotET:p.plannedSlotET,status:p.status,publishStatus:p.publishStatus,format:p.format,hook:p.hook,edited:p.edited,finalText:p.finalText,releaseId:p.releaseId}));console.log('one post card in full:');console.log(JSON.stringify(j.posts[0],null,1));console.log('one reply card in full:');console.log(JSON.stringify(j.replies[1],null,1));console.log('HTTP '+c.trim())})"

echo; echo "## 5 the backfilled card on its ET publish day (Nov 3)"
range "from=2026-11-03&to=2026-11-03&kind=post" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s.split('\nHTTP ')[0]);for(const p of j.posts)console.log(JSON.stringify({postId:p.postId,backfilled:p.backfilled,publishStatus:p.publishStatus,publishDateET:p.publishDateET,latestStats:p.latestStats,history:p.statsHistory.length}))})"

echo; echo "## 6 queries per page: Postgres statement log while reading the 62 days (2 pages)"
$P "alter system set log_statement = 'all'" >/dev/null; $P "select pg_reload_conf()" >/dev/null; sleep 1
docker logs sma72-postgres > /tmp/sma72-pglog-before.txt 2>&1
node "$D/check.mjs" "$U" "$API_KEY" 2026-10-05 2026-12-05 all nocompare
sleep 1; docker logs sma72-postgres 2>&1 | tail -n +$(($(wc -l < /tmp/sma72-pglog-before.txt) + 1)) | grep -oE '(execute [^:]*|statement): (SELECT|INSERT|UPDATE|DELETE|BEGIN|COMMIT)[^"]*("public"\."[A-Za-z]+")?' | sed -E 's/^(execute [^:]*|statement): (\w+)[^"]*("public"\."(\w+)")?.*/\2 \4/' | sort | uniq -c
$P "alter system reset log_statement" >/dev/null; $P "select pg_reload_conf()" >/dev/null

echo; echo "## 7 nothing was written by any range read"
snapshot > /tmp/sma72-after.txt
diff /tmp/sma72-before.txt /tmp/sma72-after.txt && echo "PostReview and Post tables identical"
