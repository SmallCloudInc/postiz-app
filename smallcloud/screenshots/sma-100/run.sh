#!/usr/bin/env bash
# The SMA-100 browser run: agent-browser (Chromium) at 1440x900, signed in as
# the local test user sma100@example.com on the throwaway stack (up.sh), with
# `next dev` from this branch on :4100. Clicks every link on /write/settings
# that goes to a classic page and checks it opens a new tab while the desk
# tab stays on /write/settings, then checks in-desk links still navigate in
# the same tab. Writes browser-run.txt and the numbered screenshots.
set -uo pipefail
cd "$(dirname "$0")"
S="--session ${SESSION:-sma100}"
A() { agent-browser $S "$@"; }
W=http://localhost:4100
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 600 >/dev/null; A eval "$X" >/dev/null; A screenshot "$1" >/dev/null; }
log() { echo "$*" | tee -a browser-run.txt; }
tabs() { A tab list --json | jq '.data.tabs | length'; }
other() { A tab list --json | jq -r --arg d "$DESK" '.data.tabs[] | select(.tabId != $d) | .tabId' | head -1; }
settings() { A tab "$DESK" >/dev/null; A open $W/write/settings >/dev/null; A wait --text "Classic Postiz" >/dev/null; A wait 800 >/dev/null; }
attrs() { A eval "(e=>e?e.getAttribute('target')+' / rel='+e.getAttribute('rel'):'missing')(document.querySelector('$1'))"; }
# click a link, then report: tabs before/after, the desk tab's URL, the new tab's URL and first heading
newtab() {
  local sel="$1" name="$2" shotfile="${3:-}"
  local before after desk url head
  before=$(tabs)
  log "$name: target=$(attrs "$sel")"
  A click "$sel" >/dev/null; A wait 2500 >/dev/null
  after=$(tabs)
  local nt; nt=$(other)
  desk=$(A tab "$DESK" >/dev/null; A get url)
  A tab "$nt" >/dev/null; A wait --load networkidle >/dev/null 2>&1; A wait 1500 >/dev/null
  url=$(A get url); head=$(A eval "document.querySelector('h1,h2')?.textContent?.trim() || document.title")
  [ -n "$shotfile" ] && shot "$shotfile"
  A tab close "$nt" >/dev/null; A tab "$DESK" >/dev/null
  log "  tabs $before -> $after; desk tab still on $desk; new tab: $url (first heading: $head)"
}

: > browser-run.txt
log "# SMA-100 browser run ($(date -u +%FT%TZ)), agent-browser (Chromium) 1440x900, local user sma100@example.com, next dev from $(git rev-parse --short HEAD)+working tree"
A set viewport 1440 900 >/dev/null
DESK=$(A tab list --json | jq -r '.data.tabs[] | select(.active) | .tabId')
settings
shot 1-desk-settings.png
log "Links in main on /write/settings: $(A eval "[...document.querySelectorAll('main a')].map(a=>a.textContent.trim()+' '+a.getAttribute('href')+' target='+a.target).join(' | ')")"
log ""
log "## AC1: classic links open in a new tab"
i=0
for href in /settings /media /analytics /review /launches; do
  i=$((i+1)); settings
  newtab "main section a[href=\"$href\"]" "Open $href" "$([ $i = 1 ] && echo 2-classic-settings-new-tab.png)"
done
settings
newtab "main a[href^=\"/launches?added=\"]" "Finish setup (LinkedIn page mid-setup)"
settings
A eval "[...document.querySelectorAll('main button')].find(b=>b.textContent.includes('Connect a channel')).click()" >/dev/null; A wait --text "Classic Postiz" >/dev/null; A wait 800 >/dev/null
shot 3-connect-dialog.png
newtab "[role=dialog] a[href=\"/launches\"]" "Connect dialog: Classic Postiz"
A tab "$DESK" >/dev/null
log "  connect dialog still open in the desk tab: $(A eval "!!document.querySelector('[role=dialog]')")"
log ""
log "## AC2: in-desk links still open in the same tab"
for href in /queue /write /library; do
  settings; before=$(tabs)
  log "rail $href: target='$(A eval "document.querySelector('nav a[href=\"$href\"]:not(:empty)')?.getAttribute('target')")'"
  A eval "[...document.querySelectorAll('nav a[href=\"$href\"]')].pop().click()" >/dev/null; A wait 2500 >/dev/null
  log "  tabs $before -> $(tabs); this tab now on $(A get url)"
done
A open $W/write >/dev/null; A wait 2000 >/dev/null; before=$(tabs)
A eval "document.querySelector('nav a[href=\"/write/settings\"]').click()" >/dev/null; A wait 2500 >/dev/null
log "rail Settings from /write: tabs $before -> $(tabs); this tab now on $(A get url)"
shot 4-back-on-settings.png
