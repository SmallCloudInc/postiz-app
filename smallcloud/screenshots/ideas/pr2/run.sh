#!/usr/bin/env bash
# PR 2 (SMA-106, 107, 108, 111) in a real browser: agent-browser (Chromium),
# 1440x900, as the seeded local user, signed in through the login form, on the
# throwaway stack with this branch's frontend (next dev :4285). Grok Bot's
# answers are pushed with the API key, as Social would. Only /ideas. Writes
# browser-run.txt and the numbered screenshots.
cd "$(dirname "$0")"; . ../env.sh
F=$IDEAS_FRONT; KEY=$(cat $IDEAS_LOG/key); : > browser-run.txt
A() { timeout 60 agent-browser --session ideas-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
keys() { timeout 30 node ../keys.mjs "$(A get cdp-url | grep -o "ws://[^\"]*")" "$1"; }
W() { A wait $1 >/dev/null; }
log() { echo "$*" | tee -a browser-run.txt; }
shot() { W 700; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
js() { A eval "$1"; }
toast() { js "[...document.querySelectorAll('[role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n/g,' ').trim()).filter(Boolean).join(' / ')"; }
col() { js "[...document.querySelectorAll('[data-idea-column]')].map(c=>c.dataset.ideaColumn+': '+[...c.querySelectorAll('h3')].map(h=>h.innerText).join(' | ')).join('\\n')" | sed 's/\\n/\n   /g' | tee -a browser-run.txt; }
notes() { js "[...document.querySelectorAll('[data-note-group]')].map(g=>(g.querySelector('h3')?.innerText.replace(/\\n+/g,' ')||'(no heading)')+': '+g.querySelectorAll('li').length).join(' / ')"; }
push() { curl -s -o /dev/null -w '%{http_code}' -X POST $IDEAS_URL/public/v1/ideas/$1/notes -H "Authorization: $KEY" -H 'Content-Type: application/json' -d "$2"; }
req() { $PG "select \"notesRequestId\" from \"Idea\" where id='$1';"; }
log "# PR 2 browser run $(date -u +%FT%TZ), user ideas@example.com"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; W 6000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; W 7000
A open $F/ideas >/dev/null; W 9000
log "## Board"; col

log "## New idea: one text box, closing keeps the text, Ctrl+Enter creates"
A find role button click --name "New idea in To do" >/dev/null; W 600
log "focus: $(js "document.activeElement.getAttribute('aria-label')")"
keys $'How my X growth desk gets built\nA fork of Postiz, designed in Paper, built by Grok Bot with Linear, T3 threads, PR review and deploys.'
shot 1-create.png
A press Escape >/dev/null; W 400; A find role button click --name "New idea in To do" >/dev/null; W 500
log "after Esc and reopening: $(js "document.querySelector('dialog[open] textarea').value.split('\\n')[0]")"
A press Control+Enter >/dev/null; W 2000; col

log "## Drag the new idea to the end of Done, then above the first card of To do; reload"
ID=$($PG "select id from \"Idea\" where title like 'How my X%';")
A drag "[data-idea='$ID'] h3" "[data-idea-column=done] h2" >/dev/null; W 1500; col
FIRST=$($PG "select id from \"Idea\" where title like '/tmp%';")
A drag "[data-idea='$ID'] h3" "[data-idea='$FIRST'] h3" >/dev/null; W 1500
A reload >/dev/null; W 5000; log "after a reload:"; col

log "## Search, delete, undo"
A press / >/dev/null; log "/ focuses: $(js "document.activeElement.getAttribute('aria-label')")"; A type "input[type=search]" crew >/dev/null; W 400; col; A press Escape >/dev/null
X=$($PG "select id from \"Idea\" where title like 'Coil%';")
A hover "[data-idea='$X']" >/dev/null; A click "[data-idea='$X'] button" >/dev/null; W 1500
log "toast: $(toast), shown: $(js "!!document.querySelector('[data-idea=\"$X\"]')")"
A find role button click --name "Undo" >/dev/null; W 1500; log "after Undo, shown: $(js "!!document.querySelector('[data-idea=\"$X\"]')")"

log "## Detail: edits save by themselves"
A click "[data-idea='$ID'] a" >/dev/null; W 6000
log "url: $(js "location.pathname.replace(/[0-9a-f-]{36}/,'<id>')")"
A fill "textarea[aria-label=Details]" $'A fork of Postiz, designed in Paper, built by Grok Bot with Linear, T3 threads, PR review and deploys.\n\nTell how the features got built and how it works under the hood.' >/dev/null; W 2500
log "stored body ends: $($PG "select right(body,30) from \"Idea\" where id='$ID';")"
shot 2-no-notes.png
A find role link click --name "Ideas" >/dev/null; W 2500; A click "[data-idea='$ID'] a" >/dev/null; W 400
log "back on the page at once, body ends: $(js "document.querySelector('textarea[aria-label=Details]').value.slice(-30)")"; W 2500
for l in "Build story" Agents; do A find role button click --name "Add label" >/dev/null; A type "input[aria-label='Add label']" "$l" >/dev/null; A press Enter >/dev/null; W 1200; done
log "labels: $($PG "select labels from \"Idea\" where id='$ID';")"
for f in 1-open 2-confirm-now; do A upload "input[type=file]" "$(realpath ../../sma-84/$f.png)" >/dev/null; W 6000; done
for l in Quick1 Quick2; do A find role button click --name "Add label" >/dev/null; A fill "input[aria-label='Add label']" $l >/dev/null; A press Enter >/dev/null; done
A click "[aria-label='Remove label Quick1']" >/dev/null; A click "[aria-label='Remove label Quick2']" >/dev/null; W 2500; log "two labels added, then removed, back to back leaves: $($PG "select labels from \"Idea\" where id='$ID';"), focus: $(js "document.activeElement.innerText||document.activeElement.tagName")"
log "images after two uploads: $($PG "select json_array_length(media::json) from \"Idea\" where id='$ID';")"
A find role button click --name "Add image" >/dev/null; W 2500; shot 3-picker.png; A press Escape >/dev/null; W 500

log "## Gather notes with no guidance"
A find role button click --name "Gather notes" >/dev/null; W 2500; shot 4-gathering.png
log "guidance stored: '$($PG "select \"notesGuidance\" from \"Idea\" where id='$ID';")'"
N1='[{"kind":"Number","text":"53 pull requests merged since Dec 1, and 43 tagged releases.","sourceLabel":"GitHub, Dec 6","sourceUrl":"https://github.com/SmallCloudInc/postiz-app","asOf":"2026-12-06"},{"kind":"Timeline","text":"First desk commit at 1:14 AM on Dec 6. About 11,000 lines of UI landed that day.","sourceLabel":"GitHub, Dec 6","sourceUrl":"https://github.com/SmallCloudInc/postiz-app"},{"kind":"How it works","text":"One Linear issue, one T3 thread, one PR. Five at most, and only one may change the database schema.","sourceLabel":"Postiz PM"},{"kind":"How it works","text":"Postiz PM reviews each PR, then deploys it. A bad release rolls itself back.","sourceLabel":"Postiz PM"},{"kind":"Gotcha","text":"The stats webhook got a 401 on all 6 tries and nobody noticed. The app now shows a banner.","sourceLabel":"SMA-101","sourceUrl":"https://linear.app/smallcloud/issue/SMA-101"},{"kind":"Design","text":"Screens are drawn in Paper first, and the code uses the same token values.","sourceLabel":"Postiz desk"},{"kind":"Works on X","text":"A setup post with 3 numbered parts and a gotcha got 532 bookmarks from 19.2K views.","sourceLabel":"@akacronos, Dec 1"}]'
log "Social's push: $(push $ID '{"requestId":"'$(req $ID)'","notes":'"$N1"'}')"; W 12000
log "shown by itself: $(notes)"; shot 5-notes-ready.png

log "## Gather more, with guidance; then untick one, add his own"
A fill "textarea[aria-label='What should Grok Bot look for?']" "How the stats webhook broke and how we fixed it" >/dev/null
A find role button click --name "Gather more" >/dev/null; W 2500; shot 6-gathering-more.png; log "while waiting: $(notes)"
log "Social's push: $(push $ID '{"requestId":"'$(req $ID)'","notes":[{"kind":"What happened","text":"The 1-hour stats wake failed on all 6 tries and was dropped. Only a console line recorded it.","sourceLabel":"SMA-101"},{"kind":"Cause","text":"The receiver wanted a bearer token. The app only sent a signature.","sourceLabel":"SMA-101"},{"kind":"Fix","text":"Shipped the same day: missed wakes go out again, and the app shows when stats are overdue.","sourceLabel":"GitHub, Dec 6"}]}')"; W 12000
log "now: $(notes)"; shot 7-more-notes.png
A click "[data-note-group] li:nth-child(2) [role=checkbox]" >/dev/null; W 1200
A fill "textarea[aria-label='Add your own note']" "Ask Lily for the Paper file" >/dev/null; A focus "textarea[aria-label='Add your own note']" >/dev/null; A press Enter >/dev/null; W 1500
A reload >/dev/null; W 6000; log "after a reload: $(notes), unticked: $(js "document.querySelectorAll('[role=checkbox][aria-checked=false]').length")"

log "## Cancel, a reason instead of notes, and no answer after 15 minutes"
A find role button click --name "Gather more" >/dev/null; W 2000; A find role button click --name "Cancel" >/dev/null; W 2000
log "after Cancel: $($PG "select \"notesStatus\" from \"Idea\" where id='$ID';"), box back: $(js "!!document.querySelector('textarea[aria-label=\"What should Grok Bot look for?\"]')")"
A find role button click --name "Gather more" >/dev/null; W 2000
push $ID '{"requestId":"'$(req $ID)'","notes":[],"message":"That is client work, so I left it out."}' >/dev/null; W 12000; shot 8-message.png
A find role button click --name "Gather more" >/dev/null; W 2000
$PG "update \"Idea\" set \"notesRequestedAt\"=now() at time zone 'utc' - interval '16 minutes' where id='$ID';" >/dev/null; W 12000; shot 9-no-answer.png
OLD=$(req $ID); A find role button click --name "Try again" >/dev/null; W 2000; log "Try again made a new request: $([ "$OLD" != "$(req $ID)" ] && echo yes || echo no)"
A open $F/ideas >/dev/null; W 5000; shot 10-board.png

log "## The ? sheet and a phone"
A set viewport 390 844 >/dev/null; W 800; shot 11-phone-board.png; A open $F/ideas/$ID >/dev/null; W 5000; shot 12-phone-detail.png; A set viewport 1440 900 >/dev/null
log "## Wakes at the fake Social (500 to the first try of each, then 200)"
python3 - $IDEAS_LOG/wakes.log <<'P' | tee -a browser-run.txt
import json,sys,collections
rows=[json.loads(l) for l in open(sys.argv[1])]; by=collections.Counter(r['body']['eventId'] for r in rows)
print(len(rows),'requests for',len(by),'events; signed:',all(r['signed'] for r in rows),'bearer:',all(r['bearer'] for r in rows)); print('fields:',sorted({k for r in rows for k in r['body']})); print('last:',json.dumps(rows[-1]))
P
log "posts in the database: $($PG 'select count(*) from "Post";')"
A close >/dev/null
