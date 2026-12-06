#!/usr/bin/env bash
# The SMA-103 browser run: agent-browser (Chromium) as the seeded local user,
# signed in through the login form, on the throwaway stack with this branch's
# frontend (next dev :4213). Only Research's Reply and where it shows on
# Replies. Writes browser-run.txt and the numbered screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA103_FRONT
H=(-H "auth: $(cat $SMA103_LOG/auth)" -H 'Content-Type: application/json')
A() { agent-browser --session sma103-run "$@"; }
shot() { A wait 700 >/dev/null; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
toast() { A eval "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n/g,' ').trim()).filter(Boolean).join(' / ')"; }
dialog() { A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' | ')||'no dialog'"; }
active() { A eval "(document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName)+' = '+JSON.stringify(document.activeElement?.value??'')"; }
item() { $PG "select id from \"ResearchItem\" where payload like '%\"authorHandle\":\"$1\"%';"; }
card() { A eval "document.querySelector('[data-research-item=\"$(item $1)\"]')?.innerText.replace(/\\n+/g,' | ')||'not on the page'"; }
row() { A eval "document.querySelector('[data-reply-item=\"$(item $1)\"]')?.innerText.replace(/\\n+/g,' | ')||'not on the page'"; }
pick() { A click "[data-research-item='$(item $1)'] h3" >/dev/null; }
box() { A fill "[data-research-item='$(item $1)'] textarea" "$2" >/dev/null; }
stored() { $PG "select (i.payload::json->>'authorHandle')||' | '||i.kind||' '||i.status||' | '||coalesce(p.state::text,'no post')||' | reply to '||coalesce(p.settings::json->>'in_reply_to_tweet_id','-')||' | source '||i.\"sourcePostId\" from \"ResearchItem\" i left join \"Post\" p on p.id=i.\"usedPostId\" order by 1;" | sed 's/^/   /' | tee -a $OUT; }
sent() { grep 'POST /2/tweets' $SMA103_LOG/x-calls.log | grep -vc 'guard check'; }

: > $OUT
log "# SMA-103 browser run $(date -u +%FT%TZ) ($(TZ=America/Toronto date '+%a %b %-d, %-I:%M %p ET')): agent-browser (Chromium) 1440x900, user sma103@example.com"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 9000 >/dev/null
A fill "input[name=email]" sma103@example.com >/dev/null; A fill "input[name=password]" sma103-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 9000 >/dev/null
A open $F/replies >/dev/null; A wait 9000 >/dev/null
A open $F/research >/dev/null; A wait 9000 >/dev/null

log "## The card: Reply between Quote it and Dismiss, only for an X post"
for h in adak miao; do pick $h; log "$h: $(card $h)"; done
pick adak; shot 1-card.png

log "## r opens the composer; Esc, Esc closes it; g r (go to Research) opens no box"
A press r >/dev/null; A wait 600 >/dev/null; log "focus: $(active)"
shot 2-composer.png
A press Escape >/dev/null; log "Esc: $(active)"; A press Escape >/dev/null; A wait 300 >/dev/null
log "boxes after the second Esc: $(A eval "document.querySelectorAll('[data-research-item] textarea').length")"
pick miao; A press r >/dev/null; A wait 300 >/dev/null; log "r on a card without an X post, boxes: $(A eval "document.querySelectorAll('[data-research-item] textarea').length")"
pick adak; A press g >/dev/null; A press r >/dev/null; A wait 4000 >/dev/null; log "g r: $(A get url), boxes: $(A eval "document.querySelectorAll('[data-research-item] textarea').length")"
A open $F/research >/dev/null; A wait 5000 >/dev/null

log "## Later: confirm, then scheduled; the card is used"
pick adak; A press r >/dev/null; A wait 400 >/dev/null
box adak 'We count the "no"s: 6 of 10 drafts never ship.'
A press Escape >/dev/null; A press l >/dev/null; A wait 2500 >/dev/null
log "confirm: $(dialog)"; log "before the confirm:"; stored; shot 3-confirm-later.png
A press Enter >/dev/null; A wait 3500 >/dev/null
log "toast: $(toast)"; log "card: $(card adak)"; stored
A eval "document.querySelector('[data-research-item=\"$(item adak)\"]').scrollIntoView({block:'end'})" >/dev/null; shot 4-card-used.png

log "## On Replies, through the card's link"
A eval "document.querySelector('[data-research-item=\"$(item adak)\"] a[href^=\"/replies\"]').click()" >/dev/null; A wait 4000 >/dev/null
log "$(A get url)"; log "row: $(row adak)"; shot 5-replies-scheduled.png
log "## The scheduled reply can't become a post of its own or lose its card"
R=$($PG "select \"usedPostId\" from \"ResearchItem\" where id='$(item adak)';")
log "POST /posts (the calendar's save): $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $SMA103_URL/posts -d '{"type":"schedule","shortLink":false,"date":"2026-12-07T15:00:00","tags":[],"posts":[{"integration":{"id":"sma103-x"},"group":"g","value":[{"id":"'$R'","content":"<p>standalone?</p>","image":[]}],"settings":{"__type":"x","who_can_reply_post":"everyone"}}]}')"
log "PATCH /research/:id dismissed (an old Research tab): $(curl -s -w ' -> %{http_code}' "${H[@]}" -X PATCH $SMA103_URL/research/$(item adak) -d '{"status":"dismissed"}')"

log "## Cancel reply: the idea is back in Research with his text"
A find role button click --name "Cancel reply" >/dev/null; A wait 2500 >/dev/null; log "toast: $(toast)"; stored
A find role button click --name "Reply again" >/dev/null; A wait 4000 >/dev/null
log "$(A get url)"; log "focus: $(active)"
log "## Scheduled again"
A press Escape >/dev/null; A press l >/dev/null; A wait 2500 >/dev/null; A press Enter >/dev/null; A wait 3500 >/dev/null
log "toast: $(toast)"

log "## Send now with Ctrl+Enter, a double click on Send reply sends once"
B=$(sent); pick jreyes; A eval "[...document.querySelectorAll('[data-research-item=\"$(item jreyes)\"] button')].find(b=>b.innerText.startsWith('Reply')).click()" >/dev/null; A wait 500 >/dev/null
log "Reply button, focus: $(active)"
box jreyes 'A queue asks one question: what goes next?'
A press Control+Enter >/dev/null; A wait 2500 >/dev/null; log "confirm: $(dialog)"; log "sent before the confirm: $(( $(sent) - B ))"
A dblclick "dialog[open] button[data-desk-autofocus]" >/dev/null; A wait 25000 >/dev/null
log "sent: $(( $(sent) - B ))"; log "card: $(card jreyes)"; stored

log "## A deleted source post: 422, nothing written, the text stays"
pick goneposter; A press r >/dev/null; A wait 400 >/dev/null; box goneposter 'Three to eighteen minutes, never early.'
A press Control+Enter >/dev/null; A wait 2500 >/dev/null
log "toast: $(toast), $(dialog)"; log "focus: $(active)"
log "send to the blog idea through the API: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $SMA103_URL/replies/$(item miao)/send -d '{"text":"x","mode":"now"}')"
stored
A open $F/research >/dev/null; A wait 5000 >/dev/null; A eval "document.querySelector('[data-research-item=\"$(item adak)\"]').scrollIntoView()" >/dev/null; shot 6-used-sent-and-scheduled.png
A open $F/replies >/dev/null; A wait 4000 >/dev/null
log "## Replies itself: r and the box still work on Social's own thread"
A press r >/dev/null; log "focus: $(active)"
log "every tweet the fake X got from the app:"; grep 'POST /2/tweets' $SMA103_LOG/x-calls.log | grep -v 'guard check' | sed 's/^/   /' | tee -a $OUT
cp $SMA103_LOG/x-calls.log x-calls.jsonl
