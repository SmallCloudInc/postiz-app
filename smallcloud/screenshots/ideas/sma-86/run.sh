#!/usr/bin/env bash
# Generate in the image picker (SMA-86) in a real browser, on the Ideas stack
# with the fake image server (images.cjs). Run on a fresh up.sh + seed.sh.
# Writes browser-run.txt and the numbered screenshots.
cd "$(dirname "$0")"; . ../env.sh; F=$IDEAS_FRONT; : > browser-run.txt
A() { timeout 60 agent-browser --session sma86-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }; log() { echo "$*" | tee -a browser-run.txt; }
js() { A eval "$1"; }
shot() { W 500; js "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
mode() { echo $1 > $IDEAS_LOG/images-mode; }
H=(-s -H "auth: $(cat $IDEAS_LOG/auth)" -H 'Content-Type: application/json'); id() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
click() { js "(()=>{const b=[...document.querySelectorAll('$1')].find(b=>b.innerText.trim().startsWith('$2')&&!b.disabled);b?.click();return b?'clicked':'NOT FOUND: $2'})()" | grep "NOT FOUND" | tee -a browser-run.txt; }
D='dialog[open]'
state() { js "(()=>{const d=document.querySelector('$D');if(!d)return 'picker closed';return [...d.querySelectorAll('[role=tab]')].map(t=>t.innerText+(t.ariaSelected==='true'?'*':'')).join(' ')+' | sources: '+[...d.querySelectorAll('[data-image-source]')].map(s=>s.dataset.imageSource+'='+s.innerText.replace(/\\s+/g,' ').slice(0,90)).join(' ; ')+' | images '+d.querySelectorAll('[aria-label^=\"Image \"]').length+', pending '+d.querySelectorAll('[data-image-pending]').length+', alert: '+(d.querySelector('[role=alert]')?.innerText||'none')+' | focus: '+(document.activeElement.placeholder||document.activeElement.tagName)})()"; }
toast() { js "[...document.querySelectorAll('[role=status][aria-live] > div')].map(e=>e.innerText.split('\n')[0]).join(' / ')||'none'"; }
last() { tail -${1:-1} $IDEAS_LOG/images.log | head -1 | python3 -c 'import json,sys;print(json.loads(sys.stdin.read())["prompt"])' | sed 's/^/   > /' | tee -a browser-run.txt; }
media() { $PG 'select count(*)||'"' files, '"'||count(*) filter (where "originalName" is null)||'"' generated'"' from "Media";'; }
log "# SMA-86 browser run $(date -u +%FT%TZ), user ideas@example.com, fake image server"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null; A open $F/auth/login >/dev/null; W 6000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null; A find role button click --name "Sign in" >/dev/null; W 7000
if [ "$1" = off ]; then
  log "## MAGPIE_IMAGE_URL unset"; I=$($PG "select id from \"Idea\" where title like 'No notes%';")
  A open $F/ideas/$I >/dev/null; W 6000; log "idea buttons: $(js "document.querySelector('[role=group][aria-label=Images]').innerText.replace(/\\s+/g,' ')")"; shot 14-off-idea.png
  A open $F/write >/dev/null; W 6000; A press Alt+i >/dev/null; W 1500; log "Write picker: $(state)"; shot 15-off-write.png
  log "POST /desk-images: $(curl "${H[@]}" -w ' -> %{http_code}' -X POST $IDEAS_URL/desk-images -d '{"context":[],"prompt":"x"}')"; A close >/dev/null; exit
fi
I=$(curl "${H[@]}" -X POST $IDEAS_URL/ideas -d '{"status":"todo","text":"How my X growth desk gets built\nA fork of Postiz, designed in Paper, built by Grok Bot with Linear, T3 threads, PR review and deploys."}' | id "['id']")
for n in "53 pull requests merged since Dec 1, and 43 tagged releases." "One Linear issue, one T3 thread, one PR."; do curl "${H[@]}" -o /dev/null -X POST $IDEAS_URL/ideas/$I/notes -d "{\"text\":\"$n\"}"; done
N=$(curl "${H[@]}" -X POST $IDEAS_URL/ideas/$I/notes -d '{"text":"UNTICKED note, never sent."}' | id "['id']"); curl "${H[@]}" -o /dev/null -X PATCH $IDEAS_URL/ideas/$I/notes/$N -d '{"included":false}'
$PG "update \"IdeaNote\" set \"sourceLabel\"='GitHub', \"sourceUrl\"='https://example.com/SOURCE-LINK' where \"ideaId\"='$I';" >/dev/null
I2=$(curl "${H[@]}" -X POST $IDEAS_URL/ideas -d '{"text":"No notes on this idea yet"}' | id "['id']")

log "## Idea: Generate from the empty image area"
mode slow; A open $F/ideas/$I >/dev/null; W 7000; log "buttons: $(js "document.querySelector('[role=group][aria-label=Images]').innerText.replace(/\\s+/g,' ')")"; shot 1-idea.png
click '[role=group] button' '✦ Generate'; W 900; log "just opened: $(state)"; shot 2-idea-opened.png
click "$D button" '✦ Generate 3'; W 3200; log "generating: $(state)"; shot 3-idea-generating.png
A press Escape >/dev/null; W 500; log "closed meanwhile: $(state)"; until [ "$(toast)" != '"none"' ] || [ $((++T)) -gt 40 ]; do W 200; done; log "toast: $(toast)"
js "document.querySelector('[role=group] button').click()" >/dev/null; W 900; log "opened again: $(state)"; log "prompt sent:"; last 4
js "document.querySelector('$D [aria-label=\"Image 1\"]').click()" >/dev/null; shot 4-idea-picked.png
click "$D button" 'Add to idea'; W 2500; log "idea images: $($PG "select json_array_length(media::json) from \"Idea\" where id='$I';"), media: $(media)"; shot 5-idea-added.png
log "## An idea with no notes: the idea alone"
mode ok; A open $F/ideas/$I2 >/dev/null; W 5000; click '[role=group] button' '✦ Generate'; W 900; log "$(state)"; A press Enter >/dev/null; W 6000; log "Enter, nothing typed: $(state)"; last; click "$D button" Library; W 1500; log "Generated filter tags: $(js "[...document.querySelectorAll('$D button')].filter(b=>b.innerText.includes('Generated')&&b.ariaLabel).length")"; A press Escape >/dev/null

log "## Write: a thread that quotes a post"
docker exec ideas-redis redis-cli set sourcePost:x:1996000000000000001 '{"id":"1996000000000000001","text":"Quoted: agents are good at volume.","truncated":false,"author":{"name":"A","handle":"a"},"media":[]}' >/dev/null
A open $F/write >/dev/null; W 6000; A press Alt+i >/dev/null; W 900; log "empty draft: $(state), Generate $(js "[...document.querySelectorAll('$D button')].find(b=>b.innerText.includes('Generate 3')).disabled?'off':'on'")"; shot 6-write-empty.png; A press Escape >/dev/null; W 500
P=$(curl "${H[@]}" -X POST $IDEAS_URL/compose -d '{"parts":[{"text":"Shipped our review board this week."},{"text":"Lesson one: the agent is good at volume, bad at taste. The card is where taste happens."}],"quoteUrl":"https://x.com/a/status/1996000000000000001","mode":"draft"}' | id "['postId']")
A open "$F/write?draft=$P" >/dev/null; W 6000; A focus '[data-write-part="1"]' >/dev/null; A press Alt+i >/dev/null; W 1500; log "just opened on post 2: $(state)"; shot 7-write-opened.png
A fill "$D input" "Flat illustration, deep blue" >/dev/null; click "$D button" '✦ Generate 3'; W 6000; log "generated: $(state)"; last
js "document.querySelector('$D [aria-label=\"Image 2\"]').click()" >/dev/null; shot 8-write-picked.png
click "$D button" Regenerate; W 400; log "regenerating: $(state), $(js "document.querySelector('$D').innerText.match(/\\d selected/)[0]")"; W 6000; log "regenerated: $(state)"
js "document.querySelector('$D [aria-label=\"Image 1\"]').click()" >/dev/null; click "$D button" 'Add 1 to post'; W 3500; log "images per post: $($PG "select string_agg(json_array_length(coalesce(image,'[]')::json)::text,',' order by \"createdAt\", \"parentPostId\" nulls first) from \"Post\" where \"group\"=(select \"group\" from \"Post\" where id='$P') and \"deletedAt\" is null;")"; shot 9-write-added.png
log "## One of 3 fails"; mode partial; A focus '[data-write-part="0"]' >/dev/null; A press Alt+i >/dev/null; W 900; click "$D button" Regenerate; W 6000; log "$(state)"; log "toast: $(toast)"; shot 10-partial.png
log "## All fail: the last images stay"; mode fail; click "$D button" Regenerate; W 2500; log "toast: $(toast)"; log "$(state)"; shot 11-failed.png
log "## A quote that can't be read"; A press Escape >/dev/null; W 400; P2=$(curl "${H[@]}" -X POST $IDEAS_URL/compose -d '{"parts":[{"text":"Another draft."}],"quoteUrl":"https://x.com/a/status/1996000000000000002","mode":"draft"}' | id "['postId']")
A open "$F/write?draft=$P2" >/dev/null; W 6000; A press Alt+i >/dev/null; W 7000; log "$(state)"; log "hint: $(js "document.querySelector('$D').innerText.includes('The quoted post couldn’t be read')")"; A press Escape >/dev/null

log "## A draft from an idea's variation, opened from the drafts list"; mode ok
R=$(curl "${H[@]}" -X POST $IDEAS_URL/ideas/$I/variations-request -d '{"template":"build_log"}' | id "['variationsRequest']['id']")
curl -s -o /dev/null -X POST $IDEAS_URL/public/v1/ideas/$I/variations -H "Authorization: $(cat $IDEAS_LOG/key)" -H 'Content-Type: application/json' -d "{\"requestId\":\"$R\",\"variations\":[{\"angle\":\"Build log\",\"parts\":[\"I built a desk.\"]}]}"
V=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$I';")
A open "$F/write?idea=$I&variation=$V" >/dev/null; W 6000; A press Alt+i >/dev/null; W 900; log "not saved yet: $(state)"; A press Escape >/dev/null
P3=$(curl "${H[@]}" -X POST $IDEAS_URL/compose -d "{\"parts\":[{\"text\":\"I built a desk, my way.\"}],\"mode\":\"draft\",\"variationId\":\"$V\"}" | id "['postId']")
A open "$F/write?draft=$P3" >/dev/null; W 6000; A press Alt+i >/dev/null; W 1500; log "from the drafts: $(state)"; shot 12-write-from-idea.png; click "$D button" '✦ Generate 3'; W 5000; last; log "unticked note or source link in any prompt: $(grep -c 'UNTICKED\|SOURCE-LINK' $IDEAS_LOG/images.log)"
log "## Another draft doesn't show these images"; A press Escape >/dev/null; W 400; js "[...document.querySelectorAll('a[href*=\"draft=$P2\"]')][0].click()" >/dev/null; W 2500; A press Alt+i >/dev/null; W 900; log "$(state)"; A press Escape >/dev/null
log "## The image server never answers"; mode hang; A press Alt+i >/dev/null; W 6500; click "$D button" '✦ Generate 3'; S=$SECONDS; W 2000; log "$(state)"; A press Escape >/dev/null; W 400; A focus '[data-write-part="0"]' >/dev/null; A press End >/dev/null; A type '[data-write-part="0"]' " Typed while waiting." >/dev/null; W 2500; log "page still works: $($PG "select content from \"Post\" where id='$P2';")"
A press Alt+i >/dev/null; until [ "$(js "!!document.querySelector('$D [role=alert]')")" = true ] || [ $((SECONDS-S)) -gt 320 ]; do sleep 3; done; log "after $((SECONDS-S))s: $(state)"; log "toast: $(toast)"; A press Escape >/dev/null
log "## Phone"; mode ok; A set viewport 390 844 >/dev/null; A open $F/ideas/$I2 >/dev/null; W 5000; click '[role=group] button' '✦ Generate'; W 900; click "$D button" '✦ Generate 3'; W 5000; log "$(state), page overflow $(js "document.documentElement.scrollWidth-innerWidth")"; shot 13-phone.png
log "media: $(media); posts not drafts: $($PG "select count(*) from \"Post\" where state<>'DRAFT';"); tweets sent to the fake X: $(grep -c 'POST /2/tweets' $IDEAS_LOG/x-calls.log); desk code that names /media/generate-image: $(grep -rl 'generate-image' $IDEAS_ROOT/apps/frontend/src/components/desk | wc -l) files"
A close >/dev/null
