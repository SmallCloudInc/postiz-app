#!/usr/bin/env bash
# The SMA-94 browser run: agent-browser (Chromium) at 1440x900, signed in as
# the local test user (seed.sh), on the throwaway stack (env.sh). Writes
# browser-run.txt, the numbered screenshots and desk-media-flows.webm.
# Next's dev overlay is removed before each screenshot.
set -uo pipefail
cd "$(dirname "$0")"
S="--session ${SESSION:-sma94}"
A() { agent-browser $S "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 600 >/dev/null; A eval "$X" >/dev/null; A screenshot "$1" >/dev/null; }
log() { echo "$*" | tee -a browser-run.txt; }
chip() { A click "main div[role=group] button:nth-child($1)" >/dev/null; }
pressed() { A eval "[...document.querySelectorAll('main div[role=group] button[aria-pressed=true]')].map(b=>b.textContent).join()"; }
summary() { A eval "document.querySelector('main p')?.textContent"; }
waitsum() { A wait --fn "document.querySelector('main p')?.textContent.startsWith('$1')" >/dev/null; }

: > browser-run.txt
log "# SMA-94 browser run: agent-browser (Chromium) 1440x900, user sma94@example.com"
A set viewport 1440 900 >/dev/null
A open http://localhost:4294/library >/dev/null
waitsum "11 files"
log "open /library: $(summary)"
log "rail Media link (/library) aria-current: $(A get attr 'nav a[href="/library"]' aria-current)"
A click "main [class*=grid] > button:nth-child(4)" >/dev/null
log "select a generated tile: panel $(A eval "document.querySelector('aside h2')?.textContent")"
shot 1-library-preview.png
A press Escape >/dev/null; A wait 300 >/dev/null
log "Esc closes the panel: $(A eval "!document.querySelector('aside')")"
A record start ./desk-media-flows.webm >/dev/null

# filters
chip 3; waitsum "4 files"; log "filter $(pressed): $(summary)"; shot 2-filter-generated.png
chip 2; waitsum "7 files"; log "filter $(pressed): $(summary)"
chip 4; waitsum "10 files"; log "filter $(pressed): $(summary)"
chip 5; waitsum "1 file "; log "filter $(pressed): $(summary); tiles: $(A eval "[...document.querySelectorAll('main button[aria-pressed] span.truncate')].map(s=>s.textContent).join()")"
chip 1; waitsum "11 files"; log "filter $(pressed): $(summary)"

# search
A type "main input[type=search]" "desk" >/dev/null; waitsum "1 file "
log "search 'desk': $(summary); tiles: $(A eval "[...document.querySelectorAll('main button[aria-pressed] span.truncate')].map(s=>s.textContent).join()")"
shot 3-search.png
A type "main input[type=search]" "zzz" >/dev/null; A wait --text "Nothing matches" >/dev/null
log "search 'deskzzz': $(A eval "document.querySelector('main .border-dashed')?.innerText.replace(/\n/g,' / ')")"
shot 4-no-match.png
for i in 1 2 3 4 5 6 7; do A press Backspace >/dev/null; done; waitsum "11 files"; log "search cleared: $(summary)"

# upload through the page's file input (what Upload and Ctrl+U open)
A upload "main input[type=file]" /tmp/sma94-fixtures/launch-hero.png >/dev/null
waitsum "12 files"; A wait --text "launch-hero.png uploaded" >/dev/null
log "upload launch-hero.png: $(summary); toast: $(A eval "document.querySelector('[role=status]')?.innerText.split('\n')[0]"); panel: $(A eval "document.querySelector('aside h2')?.textContent")"
shot 5-uploaded-preview.png

# alt text
A fill "#desk-media-alt" "A warm yellow gradient" >/dev/null; A press Enter >/dev/null
A wait --text "Alt text saved" >/dev/null && log "alt text saved (toast)"
log "alt text in GET /media: $(A eval "fetch('http://localhost:3994/media?page=1',{credentials:'include'}).then(r=>r.json()).then(d=>d.results.find(m=>m.originalName==='launch-hero.png').alt)")"

# delete with confirm: cancel first, then delete
A click "aside button.ms-auto" >/dev/null; A wait "dialog[open]" >/dev/null
log "delete dialog: $(A eval "document.querySelector('dialog[open] h2').textContent") / $(A eval "document.querySelector('dialog[open] p').textContent")"
shot 6-delete-confirm.png
A press Escape >/dev/null; A wait 400 >/dev/null
log "Generated badge tooltip: $(A eval "document.querySelector('main [class*=grid] button span[title]')?.title")"
log "Esc cancels: dialog open=$(A eval "!!document.querySelector('dialog[open]')"), $(summary)"
A click "aside button.ms-auto" >/dev/null; A wait "dialog[open]" >/dev/null
A find role button click --name "Delete file" >/dev/null
waitsum "11 files"; log "Delete file: $(summary); toast: $(A eval "document.querySelector('[role=status]')?.innerText.split('\n')[0]"); panel open=$(A eval "!!document.querySelector('aside')")"
shot 7-after-delete.png

# the picker (Write will mount it; /desk-kit shows it until then)
A open http://localhost:4294/desk-kit >/dev/null; A wait --fn "!!document.querySelector('section[aria-label=\"Media picker\"]')" >/dev/null
A find role button click --name "Add image" >/dev/null; A wait 1500 >/dev/null
A scrollintoview "dialog[open] button[aria-label='board.png']" >/dev/null
A click "dialog[open] button[aria-label='board.png']" >/dev/null
A scrollintoview "dialog[open] [class*=grid] > button:first-child" >/dev/null
A click "dialog[open] [class*=grid] > button:first-child" >/dev/null
log "picker: picked $(A eval "[...document.querySelectorAll('dialog[open] button[aria-pressed=true] span.truncate')].map(s=>s.textContent).join()"); footer: $(A eval "document.querySelector('dialog[open] .flex-1.flex-wrap span').textContent")"
shot 8-picker-library.png
A click "dialog[open] div[role=group] button:nth-child(3)" >/dev/null; A wait 800 >/dev/null
log "picker Generated filter: $(A eval "document.querySelectorAll('dialog[open] [class*=grid] > button').length") tiles"
A click "dialog[open] div[role=group] button:nth-child(1)" >/dev/null; A wait 800 >/dev/null
A find role tab click --name "Upload" >/dev/null; A wait --text "Drop images or an MP4 here" >/dev/null
shot 9-picker-upload.png
A find role tab click --name "Library" >/dev/null; A wait 500 >/dev/null
A find role button click --name "Add 2 to post" >/dev/null; A wait 600 >/dev/null
log "Add 2 to post: dialog open=$(A eval "!!document.querySelector('dialog[open]')"); inserted: $(A eval "[...document.querySelectorAll('[data-testid=picked-media]')].map(i=>i.src.split('/').pop()).join()")"
shot 10-picker-inserted.png
A record stop >/dev/null

# phone width
A set viewport 390 844 >/dev/null
A open http://localhost:4294/library >/dev/null; waitsum "11 files"
shot 11-mobile.png
A click "main button[aria-label='board.png']" >/dev/null; A wait 800 >/dev/null
log "phone 390px, tap board.png: details dialog open=$(A eval "!!document.querySelector('dialog[open] #desk-media-alt')"), title $(A eval "document.querySelector('dialog[open] h2:not(.sr-only)')?.textContent")"
shot 12-mobile-details.png
A set viewport 1440 900 >/dev/null
log "done"
