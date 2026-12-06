#!/usr/bin/env bash
# The SMA-89 browser run: agent-browser (Chromium, Playwright's engine) as the
# local test user, signed in through the login form, on a freshly seeded
# stack (up.sh, seed.sh) with this branch's frontend (next dev :4289). Only
# /insights. Writes browser-run.txt, insights.csv and the numbered shots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA89_FRONT
A() { agent-browser --session sma89-run "$@"; }
shot() { A wait 700 >/dev/null; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
cards() { A eval "[...document.querySelectorAll('main h2')].map(h=>h.parentElement.innerText.replace(/\\n+/g,' ')).slice(0,8).join(' | ')"; }
rows() { A eval "JSON.stringify([...document.querySelectorAll('section[aria-labelledby=desk-insights-posts] tbody tr')].slice(0,$1).map(r=>r.innerText.replace(/[\\n\\t]+/g,' ')))"; }
pick() { A find role button click --name "$1" >/dev/null; A wait 400 >/dev/null; }
: > $OUT
log "# SMA-89 browser run $(date -u +%FT%TZ): agent-browser (Chromium) 1440x1000, user sma89@example.com"
A set viewport 1440 1000 >/dev/null
A open $F/auth/login >/dev/null; A wait 8000 >/dev/null
A fill "input[name=email]" sma89@example.com >/dev/null; A fill "input[name=password]" sma89-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 8000 >/dev/null

log "## AC: empty states before stats arrive"
A open $F/insights >/dev/null; A wait 9000 >/dev/null
log "nothing published: $(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\\n+/g,' ')")"
log "cards: $(cards)"
shot 1-empty.png
log "$(node seed-posts.mjs posts)"
A open $F/insights >/dev/null; A wait 5000 >/dev/null
log "published, no stats: $(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\\n+/g,' ')")"
log "cards: $(cards)"
log "first row: $(rows 1)"
shot 2-no-stats.png

log "## Stats through ingest-stats, verified figures through the Weekly route"
log "$(node seed-posts.mjs stats)"
A open $F/insights >/dev/null; A wait 5000 >/dev/null
log "cards: $(cards)"
log "rows: $(rows 5)"
shot 3-insights.png
A eval "document.getElementById('desk-insights-slots').scrollIntoView()" >/dev/null
shot 4-slots.png

log "## Sort, Replies, range"
A open $F/insights >/dev/null; A wait 4000 >/dev/null
pick "Sort: Latest"; A find role menuitem click --name "Impressions" >/dev/null; A wait 400 >/dev/null
log "sorted by impressions: $(rows 3)"
shot 5-sorted.png
A find role tab click --name "Replies" >/dev/null; A wait 400 >/dev/null
log "replies: $(rows 2)"
shot 6-replies.png
A find role tab click --name "All" >/dev/null
pick "1 month"; shot 7-range.png
pick "1 week"; A wait 2500 >/dev/null
log "1 week: $(A get url) · $(cards)"

log "## CSV"
A download "section[aria-labelledby=desk-insights-posts] button:has(svg)" "$PWD/insights.csv" >/dev/null
log "$(wc -l < insights.csv) line breaks; formula-like text kept as text: $(grep -c "\"'[=@]" insights.csv) cells"
A open "$F/insights?from=2026-01-01&to=2026-12-01" >/dev/null; A wait 3500 >/dev/null
log "too long a range: $(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\\n+/g,' ')")"
log "link to classic: $(A eval "document.querySelector('main header a')?.getAttribute('href')")"
A set viewport 390 844 >/dev/null; A open $F/insights >/dev/null; A wait 5000 >/dev/null
log "the shell itself never scrolls: $(A eval "(()=>{const d=document.querySelector('.desk');return d.scrollHeight===d.clientHeight})()")"
log "phone, page wider than the screen: $(A eval "document.querySelector('main').scrollWidth > innerWidth")"
shot 8-phone.png
A close >/dev/null

log "## AC: numbers match /range"
node compare.mjs | tee -a $OUT; log "compare exit ${PIPESTATUS[0]}"
log "## AC: zero X calls. The fake X's log after the whole run, before the guard's own probes:"
log "X calls: $(grep -vc '"call":"preload"' $SMA89_LOG/x-calls.log)"
