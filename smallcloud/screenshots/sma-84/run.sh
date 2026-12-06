#!/usr/bin/env bash
# The SMA-84 browser run: agent-browser (Chromium, Playwright's engine) as the
# seeded local user, signed in through the login form, on the throwaway stack
# with this branch's frontend (next dev :4284). Only /replies. Writes
# browser-run.txt and the numbered screenshots. scheduled.sh follows it, once
# the 1 PM slot's jittered time has passed.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA84_FRONT
H=(-H "auth: $(cat $SMA84_LOG/auth)" -H 'Content-Type: application/json')
A() { agent-browser --session sma84-run "$@"; }
shot() { A wait 700 >/dev/null; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
toast() { A eval "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n/g,' ').trim()).filter(Boolean).join(' / ')"; }
dialog() { A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' | ')||'no dialog'"; }
active() { A eval "document.activeElement?.getAttribute('aria-label')||document.activeElement?.innerText||document.activeElement?.tagName"; }
sel() { A eval "document.querySelector('[data-reply-item][aria-current]')?.innerText.split('\\n')[0]"; }
item() { $PG "select id from \"ResearchItem\" where payload like '%\"authorHandle\":\"$1\"%';"; }
pick() { A click "[data-reply-item='$(item $1)']" >/dev/null; }
box() { A fill "[data-reply-item='$(item $1)'] textarea" "$2" >/dev/null; }
stored() { $PG "select i.status||' | '||(i.payload::json->>'authorHandle')||' | '||coalesce(p.state::text,'no post')||' | card '||coalesce(r.status,'-')||' | posts '||coalesce(to_char((p.\"publishDate\" at time zone 'UTC') at time zone 'America/Toronto','Dy HH24:MI:SS'),'-') from \"ResearchItem\" i left join \"Post\" p on p.id=i.\"usedPostId\" left join \"PostReview\" r on r.\"postId\"=p.id order by 1;" | sed 's/^/   /' | tee -a $OUT; log "   posts: $($PG 'select count(*) from "Post" where "deletedAt" is null;')"; }
sent() { grep -c 'POST /2/tweets' $SMA84_LOG/x-calls.log; }
lookups() { grep -c 'GET /2/tweets' $SMA84_LOG/x-calls.log; }

: > $OUT
log "# SMA-84 browser run $(date -u +%FT%TZ) ($(TZ=America/Toronto date '+%a %b %-d, %-I:%M %p ET')): agent-browser (Chromium) 1440x900, user sma84@example.com"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 6000 >/dev/null
A fill "input[name=email]" sma84@example.com >/dev/null; A fill "input[name=password]" sma84-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 7000 >/dev/null
A open $F/replies >/dev/null; A wait 9000 >/dev/null
log "items: $(A eval "JSON.stringify([...document.querySelectorAll('[data-reply-item]')].map(e=>e.innerText.split('\\n').slice(0,2).join(' ')))")"
log "box on load: $(A eval "JSON.stringify(document.querySelector('[data-reply-item] textarea').value)") (nothing drafted)"
shot 1-open.png

log "## Keys: j, k, r; sending an empty box"
A press j >/dev/null; log "j: $(sel)"; A press k >/dev/null; log "k: $(sel)"
A press l >/dev/null; A wait 400 >/dev/null; log "l with no text: $(toast), $(dialog)"
A press Escape >/dev/null; A press r >/dev/null; log "r focuses: $(active)"

log "## Send now: Ctrl+Enter asks, Cancel sends nothing, a double click on Send reply sends once"
B=$(sent); G=$(lookups)
box adak $'We count the "no"s: 6 of 10 drafts < good enough & never ship.\n\nCard schema: https://example.com/cards'
A press Control+Enter >/dev/null; A wait 2500 >/dev/null
log "confirm: $(dialog)"; log "lookups by the dry run: $(( $(lookups) - G )), sent: $(( $(sent) - B ))"
shot 2-confirm-now.png
A find role button click --name "Cancel" >/dev/null; A wait 1000 >/dev/null
log "after Cancel, sent: $(( $(sent) - B ))"; stored
A press Control+Enter >/dev/null; A wait 2500 >/dev/null
A dblclick "dialog[open] button[data-desk-autofocus]" >/dev/null; A wait 1200 >/dev/null
log "toast: $(toast)"
A wait 25000 >/dev/null
log "sent: $(( $(sent) - B ))"; stored
A eval "[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Done')).click()" >/dev/null; A wait 4000 >/dev/null
log "Done: $(A eval "document.querySelector('[data-reply-item=\"$(item adak)\"]')?.innerText.replace(/\\n+/g,' | ')")"
log "its link: $(A eval "[...document.querySelectorAll('[data-reply-item=\"$(item adak)\"] a')].pop().href")"
shot 3-sent.png

log "## Two sends of the same thread at the same moment, through the API"
B=$(sent); I=$(item samdev)
for n in 1 2; do curl -s -o $SMA84_LOG/race$n -w "%{http_code}\n" "${H[@]}" -X POST $SMA84_URL/replies/$I/send -d '{"text":"The publish button. Always a person.","mode":"now"}' > $SMA84_LOG/code$n & done; wait
log "answers: $(cat $SMA84_LOG/code1 $SMA84_LOG/code2 | sort | tr '\n' ' ')"; sleep 25; log "tweets to that thread: $(grep 'POST /2/tweets' $SMA84_LOG/x-calls.log | grep -c 'Always a person')"

log "## A deleted thread: 422, nothing created"
A open $F/replies >/dev/null; A wait 5000 >/dev/null
pick goneposter; box goneposter 'Three to eighteen minutes, never early.'
A press Control+Enter >/dev/null; A wait 2000 >/dev/null
log "toast: $(toast), $(dialog)"; shot 4-deleted-thread.png
log "a send without the dry run: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $SMA84_URL/replies/$(item goneposter)/send -d '{"text":"x","mode":"now"}')"
stored

log "## Later on a 9h old thread: l warns; then Cancel reply gives the text back"
pick miao; box miao 'Keeping a fork in sync is a weekly chore, not a one-off.'
A press Escape >/dev/null; A press l >/dev/null; A wait 2500 >/dev/null
log "confirm: $(dialog)"; shot 5-later-old-thread.png
A press Enter >/dev/null; A wait 2000 >/dev/null; log "toast: $(toast)"; stored
A find role button click --name "View" >/dev/null; A wait 1500 >/dev/null; shot 6-scheduled.png
A find role button click --name "Cancel reply" >/dev/null; A wait 2500 >/dev/null
log "toast: $(toast)"; log "box: $(A eval "document.querySelector('[data-reply-item=\"$(item miao)\"] textarea')?.value")"; stored

log "## Later on a fresh thread, left to go out (scheduled.sh checks it)"
pick jreyes; box jreyes 'A queue asks one question: what goes next?'
A press Escape >/dev/null; A press l >/dev/null; A wait 2500 >/dev/null
log "confirm: $(dialog)"
A press Enter >/dev/null; A wait 2000 >/dev/null; log "toast: $(toast)"; stored
log "slots, the next one still free for an original post: $(curl -s "${H[@]}" "$SMA84_URL/compose/slots?days=1" | python3 -c 'import json,sys;s=json.load(sys.stdin)["slots"][0];print(s["time"],"free" if s["free"] else "taken")')"

log "## The scheduled reply can't lose its target or be answered twice"
I=$(item jreyes); R=$($PG "select \"usedPostId\" from \"ResearchItem\" where id='$I';")
log "PUT /public/v1/posts/:id/settings: $(curl -s -w ' -> %{http_code}' -X PUT $SMA84_URL/public/v1/posts/$R/settings -H "Authorization: $(cat $SMA84_LOG/key)" -H 'Content-Type: application/json' -d '{"settings":{"who_can_reply_post":"everyone"}}')"
log "POST /posts (the editor's save): $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $SMA84_URL/posts -d '{"type":"schedule","shortLink":false,"date":"2026-12-07T15:00:00","tags":[],"posts":[{"integration":{"id":"sma84-x"},"group":"g","value":[{"id":"'$R'","content":"<p>standalone?</p>","image":[]}],"settings":{"__type":"x","who_can_reply_post":"everyone"}}]}')"
for s in new dismissed; do log "PATCH /replies/:id $s: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X PATCH $SMA84_URL/replies/$I -d '{"status":"'$s'"}')"; done
log "stored settings: $($PG "select settings from \"Post\" where id='$R';")"

log "## x dismisses, Undo brings it back"
pick lenap; A press Escape >/dev/null; A press x >/dev/null; A wait 1500 >/dev/null
log "toast: $(toast)"; shot 7-dismissed.png
A find role button click --name "Undo" >/dev/null; A wait 2000 >/dev/null
log "after Undo: $($PG "select status from \"ResearchItem\" where id='$(item lenap)';")"

log "## Other days, the ? sheet, a phone"
A open "$F/replies?date=2026-12-05" >/dev/null; A wait 4000 >/dev/null
log "Dec 5: $(A eval "document.querySelector('main').innerText.replace(/\\n+/g,' | ')")"
A open $F/replies >/dev/null; A wait 4000 >/dev/null
A press "?" >/dev/null; A wait 800 >/dev/null; shot 8-shortcuts.png; A press Escape >/dev/null
A set viewport 390 844 >/dev/null; A wait 800 >/dev/null; shot 9-phone.png; A set viewport 1440 900 >/dev/null
