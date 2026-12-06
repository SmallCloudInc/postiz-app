#!/usr/bin/env bash
# The SMA-83 browser run: agent-browser (Chromium, Playwright's engine) as the
# local test user (seed.sh), signed in through the login form, on the
# throwaway stack (up.sh) with this branch's frontend (next dev :4283). Only
# /queue and what it touches (Write's ?slot= and its Up next strip). Seeds a
# queue through POST /compose first. Writes browser-run.txt and the numbered
# screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA83_FRONT
C=$(cat $SMA83_LOG/auth); H=(-H "auth: $C" -H 'Content-Type: application/json')
A() { agent-browser --session sma83-run "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
toast() { A eval "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n(Undo|Open)?\\n?×?/g,' ').trim()).filter(Boolean).join(' / ')"; }
selected() { A eval "document.activeElement?.getAttribute('aria-label')"; }
# the queue as stored: first line, state, card's slot in ET
queue() { $PG "select substr(p.content,4,28)||' | '||p.state||' | '||to_char((r.\"plannedSlot\" at time zone 'UTC') at time zone 'America/Toronto','Dy HH24:MI')||' | posts '||to_char((p.\"publishDate\" at time zone 'UTC') at time zone 'America/Toronto','HH24:MI') from \"Post\" p join \"PostReview\" r on r.\"postId\"=p.id where p.\"parentPostId\" is null and p.\"deletedAt\" is null order by p.state desc, r.\"plannedSlot\";" | sed 's/^/   /' | tee -a $OUT; }
# an ET day and time as the UTC slot /compose takes
slot() { date -u -d "TZ=\"America/Toronto\" $1 $2" +%Y-%m-%dT%H:%M:%S.000Z; }
compose() { curl -s "${H[@]}" -X POST $SMA83_URL/compose -d "$1" | python3 -c 'import json,sys;print(json.load(sys.stdin)["postId"])'; }
# the page is never reloaded by an action: a marker set on window survives
marked() { A eval "window.__sma83 === 1"; }
TOM=$(TZ=America/Toronto date -d tomorrow +%F); TUE=$(TZ=America/Toronto date -d '+2 days' +%F); WED=$(TZ=America/Toronto date -d '+3 days' +%F)
S='"settings":{"who_can_reply_post":"everyone"}'
M=$($PG "select id||'|'||path from \"Media\" where \"originalName\"='launch-hero.png';")

: > $OUT
log "# SMA-83 browser run $(date -u +%FT%TZ) ($(TZ=America/Toronto date '+%a %b %-d, %-I:%M %p ET')): agent-browser (Chromium) 1440x900, user sma83@example.com"
log "## Seed: four queued posts and two drafts, through POST /compose"
P1=$(compose '{"parts":[{"text":"Shipped our review board this week. Every post our agent drafts now lands on a card."},{"text":"Lesson one: volume is easy, taste is the job."},{"text":"Lesson two: a calm queue beats a busy calendar."}],"mode":"next",'"$S"'}')
P2=$(compose '{"parts":[{"text":"Three things I would tell myself before building a social agent"}],"mode":"next",'"$S"'}')
P3=$(compose '{"parts":[{"text":"What a calm writing tool feels like, in one screenshot.","media":[{"id":"'${M%%|*}'","path":"'${M#*|}'"}]}],"mode":"next",'"$S"'}')
P4=$(compose '{"parts":[{"text":"Put the slot time on the card, not in your head."}],"mode":"slot","slot":"'$(slot $TUE 10:30)'",'"$S"'}')
D1=$(compose '{"parts":[{"text":"Lesson one: the agent is good at volume, bad at taste."}],"mode":"draft"}')
D2=$(compose '{"parts":[{"text":"Most posting tools optimise for volume. We optimised for saying no."}],"mode":"draft"}')
queue

A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 5000 >/dev/null
A fill "input[name=email]" sma83@example.com >/dev/null; A fill "input[name=password]" sma83-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 7000 >/dev/null

log "## Up next: one row per slot, grouped by day; real (jittered) time, slot, first line, media and thread badges; free slots faint"
A open $F/queue >/dev/null; A wait 8000 >/dev/null
A eval "window.__sma83 = 1" >/dev/null
log "next-up banner: $(A eval "document.querySelector('main .bg-desk-accent-soft')?.innerText.replace(/\\n/g,' ')")"
log "rows: $(A eval "JSON.stringify([...document.querySelectorAll('[data-queue-row]')].slice(0,8).map(e=>e.getAttribute('aria-label')))")"
log "badges: $(A eval "JSON.stringify([...document.querySelectorAll('[data-queue-row] .rounded-full')].map(e=>e.innerText.replace(/\\n/g,' ')))")"
shot 1-up-next.png

log "## t: move to top (selected with a click, then j/k)"
A click "[data-queue-row='$P4']" >/dev/null; A press k >/dev/null; A press j >/dev/null
log "selected after k, j: $(selected)"
A press t >/dev/null; A wait 4000 >/dev/null
log "toast: $(toast) · selected: $(selected) · same page (no reload): $(marked)"
queue
shot 2-top.png

log "## n: next free slot"
A press n >/dev/null; A wait 4000 >/dev/null
log "toast: $(toast) · selected: $(selected)"

log "## m: move to an exact slot (tomorrow 10:30 AM)"
A press m >/dev/null; A wait 800 >/dev/null
shot 3-move-dialog.png
A eval "[...document.querySelectorAll('dialog[open] section')].find(s=>s.innerText.startsWith('Tomorrow')).querySelectorAll('button').forEach(b=>b.innerText.startsWith('10:30 AM')&&b.click())" >/dev/null
A wait 4000 >/dev/null
log "toast: $(toast) · selected: $(selected) · same page: $(marked)"
queue

log "## u: unschedule, then Undo"
A press u >/dev/null; A wait 2500 >/dev/null
log "toast: $(toast) · selected (the slot it left): $(selected)"
shot 4-unscheduled.png
log "stored: $($PG "select state from \"Post\" where id='$P4';")"
A find role button click --name Undo >/dev/null; A wait 3000 >/dev/null
log "after Undo: $(toast)"
queue

log "## Drag a draft from the rail onto tomorrow's 8:30 AM slot"
A drag "a[href='/write?draft=$D2']" "[data-queue-row='slot:$(slot $TOM 08:30)']" >/dev/null; A wait 4000 >/dev/null
log "toast: $(toast) · same page: $(marked)"
shot 5-drag-draft.png
queue

log "## Drag to reorder: the 8 PM post onto the 4 PM post"
A drag "[data-queue-row='$P2'] [title^='Drag']" "[data-queue-row='$P1']" >/dev/null
for i in $(seq 1 10); do sleep 1; T=$(toast); [ "$T" != '""' ] && break; done
log "toast: $T · same page: $(marked)"
queue

log "## AC: a stale reorder shows a refresh prompt"
log "another tab moves the last post to the top: $(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" -X PUT $SMA83_URL/compose/$D2/slot -d '{"position":"top"}')"
A drag "[data-queue-row='$P1'] [title^='Drag']" "[data-queue-row='$P2']" >/dev/null; A wait 3000 >/dev/null
log "prompt: $(A eval "document.querySelector('[role=alert]')?.innerText.replace(/\\n/g,' · ')")"
shot 6-stale-refresh.png
log "stored (nothing moved):"; queue
A find role button click --name Refresh >/dev/null; A wait 3000 >/dev/null
log "after Refresh: prompt $(A eval "document.querySelector('[role=alert]') ? 'still shown' : 'gone'") · first row: $(A eval "document.querySelector('[data-queue-row]')?.getAttribute('aria-label')")"

log "## AC: an empty slot offers 'Write for this slot' (↵), Write queues the post there"
FREE=$(slot $TOM 12:30)
A click "[data-queue-row='slot:$FREE']" >/dev/null
log "row: $(selected) · button: $(A eval "document.querySelector(\"[data-queue-row='slot:$FREE'] button\")?.innerText.replace(/\\n/g,' ')")"
shot 7-write-for-slot.png
A press Enter >/dev/null; A wait 6000 >/dev/null
log "url: $(A get url)"
log "note: $(A eval "document.querySelector('main [role=status].bg-desk-accent-soft')?.innerText")"
A click "[data-write-part='0']" >/dev/null
A keyboard type "Written for the 12:30 slot from the queue." >/dev/null; A wait 3000 >/dev/null
shot 8-write-slot-note.png
A press Control+Alt+Enter >/dev/null; A wait 2500 >/dev/null
log "toast: $(toast)"
queue

log "## Write's side panel: the Up next strip"
A open $F/write >/dev/null; A wait 6000 >/dev/null
log "strip: $(A eval "[...document.querySelectorAll('aside section')].find(s=>s.getAttribute('aria-label')==='Up next')?.innerText.replace(/\\n/g,' · ')")"
shot 9-write-up-next.png

log "## Week grid: Sun to Sat, Today pill, America/Toronto chip, dashed slots, posts with their real time"
A open "$F/queue?view=week" >/dev/null; A wait 7000 >/dev/null
A eval "window.__sma83 = 1" >/dev/null
log "title: $(A eval "document.querySelector('main header h1')?.innerText") · days: $(A eval "JSON.stringify([...document.querySelectorAll('main section h2')].map(h=>h.innerText.replace(/\\n/g,' ')))")"
log "footer: $(A eval "[...document.querySelectorAll('main span')].filter(s=>/slots filled/.test(s.innerText)).map(s=>s.innerText)[0]")"
shot 10-week.png
log "drag the rail's draft onto $(TZ=America/Toronto date -d "$WED" +%a) 8:30 AM:"
A drag "a[href='/write?draft=$D1']" "[data-queue-cell='slot:$(slot $WED 08:30)']" >/dev/null; A wait 4000 >/dev/null
log "toast: $(toast)"
log "drag the 12:30 post between slots, onto $(TZ=America/Toronto date -d "$WED" +%a) 2:30 PM:"
W=$($PG "select id from \"Post\" where content like '%Written for the 12:30%' and \"deletedAt\" is null;")
A drag "[data-queue-cell='$W']" "[data-queue-cell='slot:$(slot $WED 14:30)']" >/dev/null; A wait 4000 >/dev/null
log "toast: $(toast) · same page: $(marked)"
shot 11-week-drag.png
queue
A find role button click --name "Next week" >/dev/null; A wait 1000 >/dev/null
log "next week: $(A eval "document.querySelector('main header h1')?.innerText")"
shot 12-week-next.png
A find role button click --name "Today" >/dev/null

log "## ? sheet lists the queue's keys"
A open $F/queue >/dev/null; A wait 6000 >/dev/null
A eval "document.activeElement.blur()" >/dev/null; A press "?" >/dev/null; A wait 800 >/dev/null
log "sheet: $(A eval "[...document.querySelectorAll('dialog[open] section')].map(s=>s.innerText.replace(/\\n+/g,' ')).join(' || ')")"
shot 13-shortcuts.png
A press Escape >/dev/null

log "## Phone"
A set viewport 390 844 >/dev/null; A open $F/queue >/dev/null; A wait 6000 >/dev/null
shot 14-phone.png
A set viewport 1440 900 >/dev/null
