#!/usr/bin/env bash
# The SMA-96 browser run: agent-browser (Chromium), signed in through the
# login form as the local test user (seed.sh), on the throwaway stack
# (up.sh) with this branch's frontend (next dev :4296). GET /media is made to
# fail by sma96-edge while $SMA96_LOG/fail-media exists. Writes
# browser-run.txt and the numbered screenshots. PREFIX=before- runs the badge
# and error checks against the base code for the comparison shots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
P=${PREFIX:-}; OUT=${P}browser-run.txt
A() { agent-browser --session sma96 "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$P$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
summary() { A eval "document.querySelector('main p')?.textContent"; }
state() { A eval "(document.querySelector('main [role=alert]')||document.querySelector('main .border-dashed'))?.innerText.replace(/\n/g,' / ')||'(grid)'"; }
# every ▶ Video badge: its height (one line is 18px), whether it fits its tile, and the tile width
badges() { A eval "JSON.stringify([...document.querySelectorAll('main button[aria-pressed] span')].filter(s=>s.children.length===0&&s.textContent.startsWith('▶')).map(s=>{const b=s.getBoundingClientRect(),t=s.closest('button').getBoundingClientRect();return {tile:Math.round(t.width),h:Math.round(b.height),inside:b.right<=t.right-7&&b.left>=t.left}}))"; }
fail() { touch $SMA96_LOG/fail-media; }; heal() { rm -f $SMA96_LOG/fail-media; }
chip() { A click "main div[role=group] button:nth-child($1)" >/dev/null; }

: > $OUT; heal
log "# SMA-96 browser run ${P:+(${P%-}: base code) }$(date -u +%FT%TZ): agent-browser (Chromium), user sma96@example.com"

log "## AC2: the ▶ Video badge stays on one line on every tile size"
for vp in "1440 900" "1180 900" "1024 768" "820 1180" "390 844" "360 740"; do
  A set viewport $vp >/dev/null; A open $SMA96_FRONT/library >/dev/null
  A wait --fn "document.querySelector('main p')?.textContent.startsWith('9 files')" >/dev/null
  chip 3 >/dev/null; A wait --fn "document.querySelector('main p')?.textContent.startsWith('5 files')" >/dev/null; A wait 800 >/dev/null
  log "viewport ${vp/ /x}, Generated filter: $(badges)"
  case "$vp" in "1440 900") shot 1-badge-desktop.png;; "1180 900") shot 2-badge-1180.png;; "390 844") shot 3-badge-phone.png;; esac
done

A set viewport 1440 900 >/dev/null
A eval "document.querySelector('main [class*=grid]').style.width='132px'" >/dev/null; A wait 500 >/dev/null
log "grid forced to one 132px column (the grid's smallest tile): $(badges)"
shot 3b-badge-132px.png

log "## AC1: a failed media load shows an error state with a retry"
A set viewport 1440 900 >/dev/null
fail; A open $SMA96_FRONT/library >/dev/null; A wait 4000 >/dev/null
log "open /library while GET /media answers 500: summary \"$(summary)\"; shows: $(state)"
shot 4-load-failed.png
[ -n "$P" ] && { heal; log "(base code: stops here)"; exit 0; }
log "  'No media yet' on the page: $(A eval "document.body.innerText.includes('No media yet')")"
before=$(grep -c ' 500 ' $SMA96_LOG/edge.log)
A click "main [role=alert] button" >/dev/null; A wait 2500 >/dev/null
log "Try again while still failing: GET /media 500s at the edge $before -> $(grep -c ' 500 ' $SMA96_LOG/edge.log); shows: $(state)"
heal; A click "main [role=alert] button" >/dev/null
A wait --fn "document.querySelector('main p')?.textContent.startsWith('9 files')" >/dev/null
log "Try again after the backend recovers: summary \"$(summary)\"; shows: $(state); tiles $(A eval "document.querySelectorAll('main [class*=grid] > button').length")"
shot 5-retry-recovered.png
fail; chip 5; A wait 4000 >/dev/null
log "Video filter while GET /media fails (the old page stays cached): summary \"$(summary)\"; shows: $(state)"
shot 6-filter-failed.png
heal; A click "main [role=alert] button" >/dev/null
A wait --fn "document.querySelector('main p')?.textContent.startsWith('4 files')" >/dev/null
log "Try again: summary \"$(summary)\"; shows: $(state)"
chip 1; A wait --fn "document.querySelector('main p')?.textContent.startsWith('9 files')" >/dev/null
A type "main input[type=search]" "zzz" >/dev/null; A wait --text "Nothing matches" >/dev/null
log "unchanged, a search with no match: $(state)"
log "## A real empty library still shows the empty state"
$PG "update \"Media\" set \"deletedAt\"=now() where \"deletedAt\" is null and \"organizationId\"=(select id from \"Organization\" limit 1) returning 1" >/dev/null
A open $SMA96_FRONT/library >/dev/null; A wait --text "No media yet" >/dev/null
log "every file deleted: summary \"$(summary)\"; shows: $(state)"
shot 7-real-empty.png
$PG "update \"Media\" set \"deletedAt\"=null" >/dev/null
log "edge log (forced failures):"; sed 's/^/  /' $SMA96_LOG/edge.log | tee -a $OUT >/dev/null
