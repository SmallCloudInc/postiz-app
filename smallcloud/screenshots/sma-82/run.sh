#!/usr/bin/env bash
# The SMA-82 browser run: agent-browser (Chromium) as the local test user
# (seed.sh), signed in through the login form, on the throwaway stack (up.sh)
# with this branch's frontend (next dev :4282). Only /write and what it
# touches. Writes browser-run.txt and the numbered screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA82_FRONT
A() { agent-browser --session sma82-run "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
parts() { A eval "JSON.stringify([...document.querySelectorAll('[data-write-part]')].map(e=>e.value))"; }
status() { A eval "document.querySelector('main header [role=status]')?.textContent"; }
toast() { A eval "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n(Open)?\\n?×?/g,' ').trim()).filter(Boolean).join(' / ')"; }
blur() { A eval "document.activeElement.blur()" >/dev/null; }
fresh() { A open $F/write >/dev/null; A wait 4500 >/dev/null; A click "[data-write-part='0']" >/dev/null; }
R=$($PG 'select id from "ResearchItem" limit 1;')
M=$($PG "select id from \"Media\" where \"originalName\"='launch-hero.png';")

: > $OUT
log "# SMA-82 browser run $(date -u +%FT%TZ) ($(TZ=America/Toronto date '+%a %b %-d, %-I:%M %p ET')): agent-browser (Chromium) 1440x900, user sma82@example.com"
A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 4000 >/dev/null
A fill "input[name=email]" sma82@example.com >/dev/null; A fill "input[name=password]" sma82-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 6000 >/dev/null

log "## A thread: ⌘↵ adds a post, the 280 ring, the link warning, a quote, the side preview, autosave"
fresh
A type "[data-write-part='0']" "Shipped our review board this week. Every post our agent drafts now lands on a card, gets a human yes or no, then goes out on time. Notes at postiz.com/blog" >/dev/null
A press Control+Enter >/dev/null
A keyboard type "Lesson one: the agent is good at volume, bad at taste. The card is where taste happens." >/dev/null
A press Alt+q >/dev/null; A wait 300 >/dev/null; A keyboard type "https://x.com/paper/status/1996069200000000002" >/dev/null
A wait 4000 >/dev/null
log "parts: $(parts)"
log "url: $(A get url) · status: $(status)"
log "link warning: $(A eval "document.querySelector('[role=note]')?.textContent")"
log "rings: $(A eval "JSON.stringify([...document.querySelectorAll('[role=img][aria-label*=characters]')].map(e=>e.getAttribute('aria-label')))")"
log "preview (after link stripping): $(A eval "JSON.stringify([...document.querySelectorAll('aside article p')].map(p=>p.textContent))")"
shot 1-thread-quote-link-warning-preview.png
DRAFT=$(A eval "new URLSearchParams(location.search).get('draft')" | tr -d '"')
log "stored: $($PG "select state, content from \"Post\" where id='$DRAFT';")"

log "## AC: a draft survives a reload"
A reload >/dev/null; A wait 5000 >/dev/null
log "after reload: $(parts) · quote: $(A eval "document.querySelector('[data-write-quote]')?.value") · status: $(status)"
shot 2-after-reload.png

log "## Reorder: ⌥↑ moves the focused post up"
A click "[data-write-part='1']" >/dev/null; A press Alt+ArrowUp >/dev/null; A wait 300 >/dev/null
log "after ⌥↑ on post 2: $(parts)"
A press Alt+ArrowDown >/dev/null; A wait 300 >/dev/null
log "after ⌥↓: $(parts)"

log "## Schedule split button: the arrow's tooltip"
blur; A hover "[aria-label='Add to queue in the next free slot']" >/dev/null; A wait 600 >/dev/null
log "tooltip: $(A eval "document.querySelector('[role=tooltip]')?.innerText.replace(/\\n/g,' · ')")"
shot 3-next-slot-tooltip.png

log "## Schedule dialog (S): typed time, Next slot, Browse queue, Best time, reply setting"
A mouse move 10 10 >/dev/null; blur; A press s >/dev/null; A wait 1200 >/dev/null
log "dialog: $(A eval "document.querySelector('dialog[open] h2')?.textContent") · slots listed: $(A eval "document.querySelectorAll('dialog[open] section button, dialog[open] section > div').length") · reply options: $(A eval "[...document.querySelectorAll('dialog[open] select option')].map(o=>o.textContent).join(' / ')")"
A hover "dialog[open] [aria-disabled=true]" >/dev/null; A wait 500 >/dev/null
log "Best time: aria-disabled=$(A eval "document.querySelector('dialog[open] [aria-disabled=true]')?.textContent") · tooltip: $(A eval "[...document.querySelectorAll('dialog[open] [role=tooltip]')].map(e=>e.textContent).join()")"
shot 4-schedule-dialog-best-time.png
A focus "dialog[open] input" >/dev/null; A keyboard type "in 3 hourz" >/dev/null; A wait 400 >/dev/null
log "typed 'in 3 hourz': $(A eval "document.querySelector('dialog[open] [aria-live=polite]')?.innerText.replace(/\\n/g,' · ')")"
A press Control+a >/dev/null; A keyboard type "tomorrow at 9am" >/dev/null; A wait 400 >/dev/null
log "typed 'tomorrow at 9am': $(A eval "document.querySelector('dialog[open] [aria-live=polite]')?.innerText.replace(/\\n/g,' · ')")"
shot 5-typed-time.png
A press Enter >/dev/null; A wait 3000 >/dev/null
log "toast: $(toast) · url now: $(A get url)"
log "stored: $($PG "select p.state, p.\"publishDate\", r.\"plannedSlot\" from \"Post\" p join \"PostReview\" r on r.\"postId\"=p.id where p.id='$DRAFT';") (exact: publishDate = plannedSlot)"

log "## AC: Add to queue (⌘↵ outside the editor) shows the slot and the jittered time"
fresh
A type "[data-write-part='0']" "Lesson two: put the slot time on the card, in ET, always." >/dev/null
A wait 3000 >/dev/null; blur; A press Control+Enter >/dev/null; A wait 2500 >/dev/null
log "toast: $(toast)"
shot 6-add-to-queue-toast.png
log "stored: $($PG "select p.state, r.\"plannedSlot\", p.\"publishDate\" from \"Post\" p join \"PostReview\" r on r.\"postId\"=p.id where p.content like '%Lesson two%' and p.\"deletedAt\" is null;")"

log "## AC: Publish (⌘⇧↵) asks to confirm, posts to the fake X and shows the published link"
fresh
A type "[data-write-part='0']" "Post now check on the throwaway stack, answered by the fake X." >/dev/null
A press Control+Shift+Enter >/dev/null; A wait 800 >/dev/null
log "confirm: $(A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' · ')")"
shot 7-publish-confirm.png
A press Enter >/dev/null
for i in $(seq 1 30); do sleep 3; A eval "document.querySelector('dialog[open] a[href*=status]')?.href" | grep -q /status/ && break; done
log "published dialog: $(A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' · ')")"
shot 8-published-link.png
A press Escape >/dev/null

log "## /write?research=<id>: the item in the side panel, only the quote link prefilled; the first save sets usedPostId"
A open "$F/write?research=$R" >/dev/null; A wait 5000 >/dev/null
log "before typing: text=$(parts) quote=$(A eval "document.querySelector('[data-write-quote]')?.value") · item: $($PG "select status, coalesce(\"usedPostId\",'-') from \"ResearchItem\" where id='$R';")"
log "panel: $(A eval "document.querySelector('aside section')?.innerText.replace(/\\n+/g,' · ')")"
A click "[data-write-part='0']" >/dev/null; A type "[data-write-part='0']" "Same idea, from the build side: the card is the product." >/dev/null; A wait 4000 >/dev/null
log "after the first save: url=$(A get url) · item: $($PG "select status, \"usedPostId\" from \"ResearchItem\" where id='$R';")"
shot 9-research-panel.png

log "## /write?media=<id> (Media's Use in new post): the file is attached; alt text"
A open "$F/write?media=$M" >/dev/null; A wait 5000 >/dev/null
log "images in the editor: $(A eval "document.querySelectorAll('main [role=listitem] img').length")"
A find role button click --name "Add alt text" >/dev/null; A wait 600 >/dev/null
A keyboard type "Navy to blue gradient, the launch banner" >/dev/null; A press Control+Enter >/dev/null; A wait 3500 >/dev/null
MP=$(A eval "new URLSearchParams(location.search).get('draft')" | tr -d '"')
log "stored: $($PG "select state, image from \"Post\" where id='$MP';")"
shot 10-media-attached-alt.png

log "## Image picker (⌥I) and ⌘↵ in it: adds the picture, the post stays a draft"
A click "[data-write-part='0']" >/dev/null; A type "[data-write-part='0']" "Two pictures." >/dev/null
A press Alt+i >/dev/null; A wait 1500 >/dev/null; A find role button click --name "board.png" >/dev/null; A press Control+Enter >/dev/null; A wait 3500 >/dev/null
log "stored: $($PG "select state, jsonb_array_length(image::jsonb) from \"Post\" where id='$MP';")"

log "## AC: every action is in the ? sheet"
blur; A press "?" >/dev/null; A wait 800 >/dev/null
log "sheet: $(A eval "[...document.querySelectorAll('dialog[open] section')].map(s=>s.innerText.replace(/\\n+/g,' ')).join(' || ')")"
shot 11-shortcuts-sheet.png
A press Escape >/dev/null

log "## Focus mode (⌘.)"
A click "[data-write-part='0']" >/dev/null; A press "Control+." >/dev/null; A wait 600 >/dev/null
log "rail shown: $(A eval "!!document.querySelector('#desk-rail')") · panel shown: $(A eval "!!document.querySelector('aside')")"
shot 12-focus-mode.png
A press "Control+." >/dev/null

log "## Rail: Scheduled"
A find role tab click --name "Scheduled" >/dev/null; A wait 800 >/dev/null
log "scheduled: $(A eval "JSON.stringify([...document.querySelectorAll('#desk-rail [role=tablist] ~ ul li')].map(l=>l.innerText.replace(/\\n/g,' · ')))")"
shot 13-rail-scheduled.png

log "## Phone (390x844)"
A set viewport 390 844 >/dev/null; A open "$F/write?draft=$MP" >/dev/null; A wait 4000 >/dev/null
shot 14-phone.png
A close >/dev/null
