#!/usr/bin/env bash
# The SMA-97 browser run: agent-browser (Chromium) at 1440x900, signed in as
# the local test user (seed.sh) on the throwaway stack (env.sh). Writes
# browser-run.txt, the numbered screenshots and desk-dialog-keys.webm.
# Next's dev overlay is removed before each screenshot. Keys are real key
# presses (agent-browser press), the way a user types them.
set -uo pipefail
cd "$(dirname "$0")"
F=http://localhost:4297
S="--session ${SESSION:-sma97}"
A() { agent-browser $S "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 500 >/dev/null; A eval "$X" >/dev/null; A screenshot "$1" >/dev/null; }
log() { echo "$*" | tee -a browser-run.txt; }
key() { A press "$1" >/dev/null; A wait 250 >/dev/null; }
path() { A eval "location.pathname" | tr -d '"'; }
dialogs() { A eval "[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2')?.textContent).join(' | ') || 'none'" | tr -d '"'; }
focused() { A eval "(a=>a.tagName.toLowerCase()+(a.getAttribute('aria-label')?' \"'+a.getAttribute('aria-label')+'\"':''))(document.activeElement)"; }
tiles() { A click "main [class*=grid] > button:nth-child(1)" >/dev/null; A wait 500 >/dev/null; }

: > browser-run.txt
log "# SMA-97 browser run: agent-browser (Chromium) 1440x900, user sma97@example.com, branch $(git rev-parse --short HEAD)"
A set viewport 1440 900 >/dev/null
A record start ./desk-dialog-keys.webm $F/write/settings >/dev/null
A wait --text "Connect a channel" >/dev/null

log; log "## Connect dialog (bug 1: focus and keys, bug 3: stale search)"
A find role button click --name "Connect a channel" >/dev/null; A wait "dialog[open] input" >/dev/null; A wait 800 >/dev/null
log "open Connect: dialogs=[$(dialogs)] focused=$(focused)"
key l; key i; key n
log "type l, i, n: path=$(path) search=$(A eval "document.querySelector('dialog[open] input').value") platforms=$(A eval "[...document.querySelectorAll('dialog[open] li button span')].map(s=>s.textContent).join()")"
shot 1-connect-focused-typed.png
key Escape
log "Esc: dialogs=[$(dialogs)] path=$(path)"
A find role button click --name "Connect a channel" >/dev/null; A wait "dialog[open] input" >/dev/null; A wait 800 >/dev/null
log "reopen Connect: search='$(A eval "document.querySelector('dialog[open] input').value" | tr -d '"')' platforms listed=$(A eval "document.querySelectorAll('dialog[open] li button').length") focused=$(focused)"
shot 2-connect-reopened-empty.png
A click "dialog[open] h2 ~ *" >/dev/null 2>&1; A eval "document.activeElement.blur()" >/dev/null
key n; log "n with focus off the search, dialog open: path=$(path) dialogs=[$(dialogs)]"
key g; key q; log "g then q: path=$(path) dialogs=[$(dialogs)]"
key "?"; log "?: dialogs=[$(dialogs)]"
key Escape; log "Esc: dialogs=[$(dialogs)]"

log; log "## Delete confirm on Media (bug 1)"
A open $F/library >/dev/null; A wait --fn "document.querySelectorAll('main [class*=grid] > button').length===3" >/dev/null
tiles
log "panel preview: $(A eval "document.querySelector('aside h2')?.textContent")"
A click "aside button.ms-auto" >/dev/null; A wait "dialog[open]" >/dev/null; A wait 400 >/dev/null
log "Delete opens: dialogs=[$(dialogs)] focused=$(focused)"
key g; key q; log "g then q: path=$(path) dialogs=[$(dialogs)]"
key "?"; log "?: dialogs=[$(dialogs)] (count $(A eval "document.querySelectorAll('dialog[open]').length"))"
key n; log "n: path=$(path) dialogs=[$(dialogs)]"
key "["; log "[: rail collapsed=$(A eval "localStorage.getItem('desk-rail-collapsed')")"
shot 3-delete-confirm-keys-blocked.png
key Escape; log "Esc: dialogs=[$(dialogs)], panel still $(A eval "document.querySelector('aside h2')?.textContent")"

log; log "## ? sheet over the media preview (bug 2) and its three columns"
key "?"; A wait "dialog[open]" >/dev/null
log "? over the panel preview: dialogs=[$(dialogs)]"
log "sheet columns: $(A eval "[...document.querySelectorAll('dialog[open] section')].map(s=>s.querySelector('h3').textContent+': '+[...s.querySelectorAll('dt')].map(d=>d.textContent).join(', ')).join(' || ')")"
shot 4-sheet-over-media-preview.png
key g; key w; log "g then w with the sheet open: path=$(path)"
key Escape; log "Esc: dialogs=[$(dialogs)], panel still $(A eval "document.querySelector('aside h2')?.textContent")"
shot 5-sheet-closed-panel-kept.png
key Escape; log "Esc again (no dialog): panel open=$(A eval "!!document.querySelector('aside h2')")"

log; log "## Media details as a dialog (below 1024px), then the sheet from the palette"
A set viewport 900 900 >/dev/null; A wait 500 >/dev/null
tiles
log "details dialog: dialogs=[$(dialogs)]"
key "?"; log "?: dialogs=[$(dialogs)]"
key g; key q; log "g then q: path=$(path)"
key Escape; log "Esc: dialogs=[$(dialogs)]"
A set viewport 1440 900 >/dev/null; A wait 500 >/dev/null
key Control+k; A wait 400 >/dev/null
log "Ctrl+K: dialogs=[$(dialogs)] focused=$(focused)"
key Control+k; log "Ctrl+K again in the palette: dialogs=[$(dialogs)] (count $(A eval "document.querySelectorAll('dialog[open]').length"))"
key Escape; log "Esc: dialogs=[$(dialogs)]"

log; log "## Media picker search focus (/desk-kit)"
A open $F/desk-kit >/dev/null; A wait --fn "!!document.querySelector('section[aria-label=\"Media picker\"]')" >/dev/null
A find role button click --name "Add image" >/dev/null; A wait "dialog[open] input[type=search]" >/dev/null; A wait 400 >/dev/null
log "picker: dialogs=[$(dialogs)] focused=$(focused)"
shot 6-picker-search-focused.png
key n; log "n: path=$(path) search=$(A eval "document.querySelector('dialog[open] input[type=search]').value")"
key Escape; log "Esc (a search input clears its text first, as in every browser): dialogs=[$(dialogs)] search='$(A eval "document.querySelector('dialog[open] input[type=search]')?.value" | tr -d '"')'"
key Escape; log "Esc again: dialogs=[$(dialogs)]"

log; log "## No dialog open: shortcuts work"
A open $F/library >/dev/null; A wait 1500 >/dev/null
key n; log "n: path=$(path)"
key g; key q; log "g then q: path=$(path)"
key g; key m; log "g then m: path=$(path)"
key "?"; log "?: dialogs=[$(dialogs)]"
shot 7-sheet-three-columns.png
key Escape; log "Esc: dialogs=[$(dialogs)]"
key "["; log "[: rail collapsed=$(A eval "localStorage.getItem('desk-rail-collapsed')")"
key "["; log "[ again: rail collapsed=$(A eval "localStorage.getItem('desk-rail-collapsed')")"
A record stop >/dev/null
log "done"
