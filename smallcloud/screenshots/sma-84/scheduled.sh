#!/usr/bin/env bash
# After run.sh: waits for the scheduled reply to go out at its jittered time,
# then logs what the fake X got, /range and the stats wakes.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; log() { echo "$*" | tee -a $OUT; }
A() { agent-browser --session sma84-run "$@"; }
I=$($PG "select id from \"ResearchItem\" where payload like '%\"authorHandle\":\"jreyes\"%';")
until [ "$($PG "select p.state from \"Post\" p join \"ResearchItem\" i on i.\"usedPostId\"=p.id where i.id='$I';")" = PUBLISHED ]; do sleep 10; done
log "## The scheduled reply went out ($(TZ=America/Toronto date '+%-I:%M:%S %p ET'))"
log "due: $($PG "select to_char((p.\"publishDate\" at time zone 'UTC') at time zone 'America/Toronto','Dy HH24:MI:SS') from \"Post\" p join \"ResearchItem\" i on i.\"usedPostId\"=p.id where i.id='$I';") ET"
log "every tweet the fake X got from the app:"
grep 'POST /2/tweets' $SMA84_LOG/x-calls.log | grep -v 'guard check' | sed 's/^/   /' | tee -a $OUT
D=$(TZ=America/Toronto date +%F)
log "GET /public/v1/reviews/range?kind=reply:"
curl -s -H "Authorization: $(cat $SMA84_LOG/key)" "$SMA84_URL/public/v1/reviews/range?from=$D&to=$D&kind=reply" | python3 -c '
import json,sys
for r in json.load(sys.stdin)["replies"]: print("  ",json.dumps({k:r[k] for k in ("kind","boardDate","publishStatus","publishDateET","authorHandle","targetPostId","finalText","releaseURL")},ensure_ascii=False))' | tee -a $OUT
log "stats wakes:"; docker logs sma84-orchestrator 2>&1 | grep 'stats wake started' | sed 's/^/   /' | tee -a $OUT
A open $SMA84_FRONT/replies >/dev/null; A wait 5000 >/dev/null
A eval "[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Done')).click()" >/dev/null; A wait 1200 >/dev/null
A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/10-scheduled-sent.png" >/dev/null
cp $SMA84_LOG/x-calls.log x-calls.jsonl
