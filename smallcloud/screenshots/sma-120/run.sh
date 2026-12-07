#!/usr/bin/env bash
# SMA-120 in a real browser, after before.sh. Writes browser-run.txt and the
# numbered screenshots.
. "$(dirname "$0")/lib.sh"; : > browser-run.txt
log() { echo "$*" | tee -a browser-run.txt; }
# records every distinct thing the page shows, frame by frame
watch() { js "(()=>{window.seen=[];const f=()=>{const m=document.querySelector('main');const s=(m.querySelector('[role=tab][aria-selected=true]')?.innerText||'no tabs')+' / '+m.querySelector('h1').innerText+' / cards '+m.querySelectorAll('[data-variation]').length+(/Writing variations/.test(m.innerText)?' / waiting':'')+(/Nothing here yet/.test(m.innerText)?' / EMPTY':'');if(window.seen.at(-1)!==s)window.seen.push(s);requestAnimationFrame(f)};f()})()" >/dev/null; }
seen() { js "window.seen.join('  ->  ')"; }
# the picker from the keyboard: Enter on the button, the template, Enter in the direction box
ask() { js "[...document.querySelectorAll('button')].find(b=>/^(Change|Choose a) template$/.test(b.innerText)).focus()" >/dev/null; A press Enter >/dev/null; W 600; js "document.querySelector('dialog[open] input[value=$1]').click()" >/dev/null; A focus 'dialog[open] input:not([type=radio])' >/dev/null; A press Enter >/dev/null; W 2500; }
cancel() { js "[...document.querySelectorAll('main button')].find(b=>b.innerText==='Cancel').focus()" >/dev/null; A press Enter >/dev/null; W 2000; }
login; log "# SMA-120 browser run $(date -u +%FT%TZ), user ideas@example.com"
ID=$(idea '/tmp was full')
log "## None"; go ''; log "$(state)"; shot 1-none.png; go '?view=thread'; log "$(state)"
log "## None, ask for a series, cancel it"; watch; ask series; log "$(state)"; cancel; log "$(state)"; log "frames: $(seen)"
ID=$(idea '138 GB')
log "## One type"; go ''; log "$(state)"; shot 2-one-type.png
log "## A link to an empty type"; go '?view=series'; log "$(state)"; go '?view=nonsense'; log "$(state)"
log "## Ask for a second type"; go '?view=single'; watch; ask series; log "$(state)"; log "frames: $(seen)"; shot 3-second-type-waiting.png
log "## Cancel it"; cancel; log "$(state)"; log "frames: $(seen)"; shot 4-cancelled.png
log "## Ask again, look at the single posts meanwhile, no answer after 15 minutes"; ask series
js "document.querySelector('[role=tab][aria-selected=true]').focus()" >/dev/null; A press ArrowLeft >/dev/null; W 500; log "ArrowLeft: $(state)"; A press ArrowRight >/dev/null; W 500; log "ArrowRight: $(state)"
$PG "update \"Idea\" set \"variationsRequestedAt\"=now() at time zone 'UTC' - interval '20 minutes' where id='$ID';" >/dev/null; go '?view=series'; log "$(state)"; shot 5-no-answer.png
log "## Its answer arrives"; watch; log "answer $(answer series)"; W 12000; log "$(state)"; log "frames: $(seen)"; shot 6-two-types.png
log "## Three types"; ask thread; log "answer $(answer thread)"; W 12000; log "$(state)"; shot 7-three-types.png
js "document.querySelector('[role=tab][aria-selected=true]').focus()" >/dev/null; for k in ArrowRight End Home; do A press $k >/dev/null; W 400; log "$k: $(state)"; done
log "## Get 4 more, from the keyboard, then cancel"; js "[...document.querySelectorAll('button')].find(b=>b.innerText==='Get 4 more').focus()" >/dev/null; A press Enter >/dev/null; W 2000; log "$(state)"; cancel; log "$(state)"
log "## 390px"; A set viewport 390 844 >/dev/null; go '?view=series'; shot 9-phone-three-types.png; log "wider than the screen: $(js "document.documentElement.scrollWidth>innerWidth")"
ID=$(idea 'Coil whine'); request build_log; answer single >/dev/null; go ''; log "$(state)"; shot 8-phone-one-type.png; log "wider than the screen: $(js "document.documentElement.scrollWidth>innerWidth")"
log "## Posts made: $($PG 'select count(*) from "Post";'), calls to the fake X, guard-proof.sh's own two included: $(grep -vc '"call":"preload"' $IDEAS_LOG/x-calls.log)"
A close >/dev/null
