#!/usr/bin/env bash
# The SMA-99 browser run: agent-browser (Chromium), signed in through the
# login form as the local test user (seed.sh) on the throwaway stack (up.sh),
# with this branch's frontend (next dev :4299). Writes browser-run.txt and
# the numbered screenshots. Only the desk Media page and its hand-off to
# Write are checked.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt
A() { agent-browser --session sma99 "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
summary() { A eval "document.querySelector('main p')?.textContent"; }
names() { A eval "[...document.querySelectorAll('main [class*=grid] > button')].map(b=>b.getAttribute('aria-label')).join(', ')||document.querySelector('main .border-dashed')?.innerText.split('\n')[0]"; }
chips() { A eval "[...document.querySelectorAll('main div[role=group] button')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent).join(' + ')"; }
chip() { A eval "[...document.querySelectorAll('main div[role=group] button')].find(b=>b.textContent.includes('$1')).click()" >/dev/null; A wait 1500 >/dev/null; }
files() { A wait --fn "document.querySelector('main p')?.textContent.startsWith('$1')" >/dev/null; }
search() { A click "main input[type=search]" >/dev/null; A press Control+a >/dev/null; A press Backspace >/dev/null; [ -n "$1" ] && A type "main input[type=search]" "$1" >/dev/null; A wait 1500 >/dev/null; }

: > $OUT
log "# SMA-99 browser run $(date -u +%FT%TZ): agent-browser (Chromium) 1440x900, user sma99@example.com"
A set viewport 1440 900 >/dev/null
A open $SMA99_FRONT/library >/dev/null; files '8 files'; A wait 2500 >/dev/null

log "## AC4: the title shows once"
log "h1 elements on the page: $(A eval "JSON.stringify([...document.querySelectorAll('h1')].map(h=>h.textContent+' ('+getComputedStyle(h).fontSize+')'))")"
log "top bar label: $(A eval "(()=>{const s=document.querySelector('main header > span');return s.tagName+' \"'+s.textContent+'\" '+getComputedStyle(s).fontSize+' / '+getComputedStyle(s).fontWeight})()")"

log "## AC1: video tiles show their duration"
log "badges: $(A eval "JSON.stringify([...document.querySelectorAll('main [class*=grid] > button')].map(b=>[b.getAttribute('aria-label'),[...b.querySelectorAll('span')].find(s=>s.textContent.startsWith('▶'))?.innerText]).filter(x=>x[1]))")"
log "screen reader text of a badge: $(A eval "[...document.querySelectorAll('main [class*=grid] > button span')].find(s=>s.textContent.startsWith('▶'))?.textContent")"
shot 1-library-durations.png

log "## AC3: the search field filters by the file name shown on the tile"
search board; log "search 'board': $(names)"
# stored names are random per seed: read them from the database
GEN=$($PG "select left(name,6) from \"Media\" where \"originalName\" is null and path like '%.mp4';")
TEAM=$($PG "select left(name,6) from \"Media\" where \"originalName\"='team-call.mp4';")
search $GEN; log "search '$GEN' (start of a generated video's name; it has no original name): $(names)"
shot 2-search-generated-name.png
search $TEAM; log "search '$TEAM' (start of team-call.mp4's stored name, which the tile doesn't show): $(names)"
search MP4; log "search 'MP4': $(names)"
search zzz; log "search 'zzz': $(names)"
search ''; files '8 files'

log "## AC5: type and source filters take more than one choice"
chip Generated; chip Video; log "chips [$(chips)]: $(summary) -> $(names)"
shot 3-filter-generated-video.png
chip Generated; chip Uploaded; log "chips [$(chips)]: $(summary) -> $(names)"
chip Images; log "chips [$(chips)] (both types = every type): $(summary) -> $(names)"
shot 4-filter-uploaded-images-video.png
chip Images; chip Video; log "chips [$(chips)]: $(summary)"
chip All; log "chip All clears them: [$(chips)] $(summary)"
search png; chip Generated; chip Images; log "search 'png' + chips [$(chips)]: $(names)"
search ''; chip All; files '8 files'

log "## Top bar: Search or jump to… ⌘K opens the command palette"
A eval "[...document.querySelectorAll('main header button')].find(b=>b.textContent.includes('Search or jump'))?.click()" >/dev/null; A wait 800 >/dev/null
log "palette open: $(A eval "!!document.querySelector('[role=dialog] [role=combobox], [role=dialog] input')")"
shot 5-topbar-palette.png
A press Escape >/dev/null; A wait 500 >/dev/null

log "## AC2: Use in new post opens Write with the media id"
A eval "[...document.querySelectorAll('main [class*=grid] > button')].find(b=>b.getAttribute('aria-label')==='team-call.mp4').click()" >/dev/null; A wait 1500 >/dev/null
log "panel buttons: $(A eval "[...document.querySelectorAll('aside button, aside a')].map(b=>b.textContent.trim()).filter(Boolean).join(' | ')")"
shot 6-details-use-in-post.png
ID=$($PG "select id from \"Media\" where \"originalName\"='team-call.mp4';")
A eval "[...document.querySelectorAll('aside a')].find(b=>b.textContent.includes('Use in new post')).click()" >/dev/null; A wait 4000 >/dev/null
log "after Use in new post: $(A get url) (team-call.mp4 id $ID)"
shot 7-write-with-media-id.png

log "## Phone (390x844): details dialog has Use in new post"
A set viewport 390 844 >/dev/null; A open $SMA99_FRONT/library >/dev/null; files '8 files'; A wait 2000 >/dev/null
shot 8-phone-library.png
A eval "[...document.querySelectorAll('main [class*=grid] > button')].find(b=>b.getAttribute('aria-label')==='demo.mp4').click()" >/dev/null; A wait 1500 >/dev/null
log "dialog buttons: $(A eval "[...document.querySelectorAll('[role=dialog] button, [role=dialog] a')].map(b=>b.textContent.trim()).filter(Boolean).join(' | ')")"
shot 9-phone-details.png
A set viewport 1440 900 >/dev/null
