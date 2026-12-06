#!/usr/bin/env bash
# The SMA-87 browser run: agent-browser (Chromium, Playwright's engine) as the
# local test user (seed.sh), signed in through the login form, on the
# throwaway stack (up.sh) with this branch's frontend (next dev :4287). Only
# /research and what it opens in Write. Writes browser-run.txt and the
# numbered screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA87_FRONT; T=$(TZ=America/Toronto date +%F)
H=(-H "auth: $(cat $SMA87_LOG/auth)" -H 'Content-Type: application/json')
A() { agent-browser --session sma87-run "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
toast() { A eval "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n/g,' ').trim()).filter(Boolean).join(' / ')"; }
sel() { A eval "document.querySelector('[data-research-item][aria-current]')?.getAttribute('aria-label')"; }
id() { $PG "select id from \"ResearchItem\" where \"sourcePostId\"='199608700000000000$1';"; }
card() { A eval "document.querySelector('[data-research-item=\"$1\"]')?.innerText.replace(/\\n+/g,' | ')"; }
pick() { A click "[data-research-item='$1'] h3" >/dev/null; }
# what list_research reads: GET /public/v1/research with the API key
list() { curl -s "$SMA87_URL/public/v1/research?date=$T&kind=post" -H "Authorization: $(cat $SMA87_LOG/key)" | python3 -c 'import json,sys
for i in sorted(json.load(sys.stdin)["items"],key=lambda i:i["sourcePostId"]): print("   list_research:",i["topic"],"|",i["status"],"| usedPostId",i["usedPostId"])' | tee -a $OUT; }
xcalls() { grep -vc '"call":"preload"' $SMA87_LOG/x-calls.log; }
page() { A open "$F/research${1:-}" >/dev/null; A wait 5000 >/dev/null; }
type_post() { A click "[data-write-part='0']" >/dev/null; A keyboard type "$1" >/dev/null; A wait 4500 >/dev/null; }
quote() { A eval "document.querySelector('[data-write-quote]')?.value || 'no quote link'"; }
text() { A eval "document.querySelector('[data-write-part=\"0\"]')?.value"; }
I1=$(id 1); I2=$(id 2); I3=$(id 3); I4=$(id 4)
: > $OUT
log "# SMA-87 browser run $(date -u +%FT%TZ) ($(TZ=America/Toronto date '+%a %b %-d, %-I:%M %p ET')), agent-browser (Chromium) 1440x900, user sma87@example.com"
A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 6000 >/dev/null
A fill "input[name=email]" sma87@example.com >/dev/null; A fill "input[name=password]" sma87-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 8000 >/dev/null

log "## The day's ideas"
N=$(xcalls); page; page
log "1: $(card $I1)"; log "2: $(card $I2)"; log "3 (no followers, metrics or median): $(card $I3)"
shot 1-research.png
log "## j, k"
log "selected: $(sel)"; A press j >/dev/null; log "j: $(sel)"; A press k >/dev/null; log "k: $(sel)"
log "## x dismisses, Undo brings it back, x again"
pick $I4; A press x >/dev/null; A wait 1800 >/dev/null
log "toast: $(toast) · selected: $(sel) · page scrolled: $(A eval "document.querySelector('main > .overflow-y-auto').scrollTop")px"; shot 2-dismissed.png; list
A find role button click --name Undo >/dev/null; A wait 1500 >/dev/null; log "after Undo:"; list
pick $I4; A press x >/dev/null; A wait 1500 >/dev/null
log "## AC: no X calls from this page"
log "hosts the page requested: $(A eval "JSON.stringify([...new Set(performance.getEntriesByType('resource').map(e=>new URL(e.name).host))])")"
log "API paths: $(A eval "JSON.stringify([...new Set(performance.getEntriesByType('resource').filter(e=>e.name.startsWith('$SMA87_URL')).map(e=>new URL(e.name).pathname.replace(/[0-9a-f-]{36}/,':id')))])")"
log "backend calls to X meanwhile: $(( $(xcalls) - N ))"

log "## g q and g w go to Queue and Write, they don't quote or write"
pick $I1; A press g >/dev/null; A press q >/dev/null; A wait 4000 >/dev/null; log "g q: $(A get url)"
page; pick $I1; A press g >/dev/null; A press w >/dev/null; A wait 4000 >/dev/null; log "g w: $(A get url)"

log "## w: Write about it, no quote link and no text; opening it saves nothing"
page; pick $I1; A press w >/dev/null; A wait 5000 >/dev/null
log "url: $(A get url) · quote: $(quote) · text: $(text)"; shot 3-write-about-it.png
log "status: $($PG "select status from \"ResearchItem\" where id='$I1';")"
type_post "My own words about overnight agents."
P1=$($PG "select \"usedPostId\" from \"ResearchItem\" where id='$I1';"); log "after typing: $(A get url) · quote: $(quote)"
log "## q: Quote it, only the quote link"
page; pick $I2; A press q >/dev/null; A wait 5000 >/dev/null
log "url: $(A get url) · quote: $(quote) · text: $(text)"; shot 4-quote-it.png
log "status: $($PG "select status from \"ResearchItem\" where id='$I2';")"
type_post "My own take on briefs."
P2=$($PG "select \"usedPostId\" from \"ResearchItem\" where id='$I2';")
log "## AC: used and dismissed show in list_research"; list

log "## Used ideas link to the post: draft, queued, published, no link"
page; log "draft: $(card $I1)"; shot 5-used.png
A click "[data-research-item='$I1'] a[href='/write?draft=$P1']" >/dev/null; A wait 4000 >/dev/null; log "opens: $(A get url) · text: $(text)"
log "queue it: $(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" -X PUT $SMA87_URL/compose/$P1/slot -d '{"position":"next"}')"
log "publish the other one, to the fake X: $(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" -X POST $SMA87_URL/compose -d '{"postId":"'$P2'","parts":[{"text":"My own take on briefs."}],"mode":"now","settings":{"who_can_reply_post":"everyone"}}')"
for i in $(seq 1 30); do [ "$($PG "select state from \"Post\" where id='$P2';")" = PUBLISHED ] && break; sleep 1; done
log "stored: $($PG "select state||' '||coalesce(\"releaseURL\",'') from \"Post\" where id='$P2';")"
page; log "queued: $(card $I1)"; log "published: $(card $I2)"
log "its link: $(A eval "document.querySelector('[data-research-item=\"$I2\"] a')?.href")"; shot 6-used-published.png
pick $I3; A press w >/dev/null; A wait 4000 >/dev/null; type_post "A draft to delete."
P3=$($PG "select \"usedPostId\" from \"ResearchItem\" where id='$I3';")
A open $F/queue >/dev/null; log "delete its draft: $(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" -X DELETE $SMA87_URL/compose/$P3)"
page; log "deleted: $(card $I3)"
U=$($PG "select \"releaseURL\" from \"Post\" where id='$P2';")
$PG "update \"Post\" set \"releaseURL\"=null where id='$P2';" >/dev/null
page; log "published, not confirmed by X yet (link cleared in the database): $(card $I2)"
$PG "update \"Post\" set \"releaseURL\"='$U' where id='$P2';" >/dev/null
log "## Restore puts a dismissed idea back"
A eval "[...document.querySelectorAll('[data-research-item=\"$I4\"] button')].find(b=>b.innerText==='Restore').click()" >/dev/null; A wait 1500 >/dev/null; list

log "## AC: an empty day shows the next push"
page "?date=2026-11-30"; log "$(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\\n/g,' | ')")"; shot 7-empty-day.png
A eval "Date.now=()=>new Date('$(date -u -d "TZ=\"America/Toronto\" $T 23:00" +%FT%TZ)').getTime()" >/dev/null
A find role button click --name "Previous day" >/dev/null; A wait 2500 >/dev/null
log "focus stays on the pager: $(A eval "document.activeElement.getAttribute('aria-label')")"
log "clock at 11 PM ET: $(A get url) $(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\\n/g,' | ')")"
page "?date=nope"; log "?date=nope falls back to: $(A eval "document.querySelector('main h1 + p')?.innerText")"
log "## ? sheet"
A eval "document.activeElement.blur()" >/dev/null; A press "?" >/dev/null; A wait 800 >/dev/null
log "$(A eval "[...document.querySelectorAll('dialog[open] section')].map(s=>s.innerText.replace(/\\n+/g,' ')).join(' || ')")"
A press Escape >/dev/null
log "## Phone"; A set viewport 390 844 >/dev/null; page; shot 8-phone.png
log "sideways scroll: $(A eval "[...document.querySelectorAll('main, main *')].some(e=>getComputedStyle(e).overflowX==='auto'&&e.scrollWidth>e.clientWidth)")"
A close >/dev/null
cp $SMA87_LOG/x-calls.log x-calls.jsonl
log "## Every X call the stack made (all answered or refused by the fake)"; grep -v '"call":"preload"' x-calls.jsonl | tee -a $OUT
