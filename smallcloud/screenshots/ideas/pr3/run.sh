#!/usr/bin/env bash
# PR 3 in a real browser, as pr2/run.sh: the template picker (SMA-112) and the
# single, series and thread views (SMA-114). Grok Bot's answers are pushed with
# the API key. Writes browser-run.txt and the numbered screenshots.
cd "$(dirname "$0")"; . ../env.sh
F=$IDEAS_FRONT; KEY=$(cat $IDEAS_LOG/key); : > browser-run.txt
A() { timeout 60 agent-browser --session ideas-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }
log() { echo "$*" | tee -a browser-run.txt; }
shot() { W 700; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
js() { A eval "$1"; }
answer() { curl -s -o /dev/null -w '%{http_code}' -X POST $IDEAS_URL/public/v1/ideas/$ID/variations -H "Authorization: $KEY" -H 'Content-Type: application/json' -d "$(python3 -c "import json,sys;print(json.dumps({'requestId':sys.argv[1],'variations':json.load(open('variations.json'))[sys.argv[2]]}))" "$($PG "select \"variationsRequestId\" from \"Idea\" where id='$ID';")" $1)"; }
ask() { A eval "document.querySelector('dialog[open] input[value=$1]').click()" >/dev/null; W 300; }
log "# PR 3 browser run $(date -u +%FT%TZ), user ideas@example.com"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; W 6000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; W 7000
ID=$($PG "select id from \"Idea\" where title like 'How my X%';")
$PG "update \"Idea\" set \"notesStatus\"='done' where id='$ID';" >/dev/null
A open $F/ideas/$ID >/dev/null; W 7000
A find role button click --name "Choose a template" >/dev/null; W 800
log "picker footer: $(js "document.querySelector('dialog[open] .flex-wrap span').innerText")"; shot 1-picker.png
A find role button click --name "Get 4 variations" >/dev/null; W 5000; log "url: $(js "location.pathname.split('/').pop()+location.search")"; shot 2-writing.png
log "single: $(answer single)"; W 12000; log "cards: $(js "document.querySelectorAll('[data-variation]').length")"; shot 3-single.png
A find role button click --name "Change template" >/dev/null; W 800; ask series; A find role button click --name "Get a series" >/dev/null; W 3000
log "series: $(answer series)"; W 12000; log "days: $(js "document.querySelectorAll('[data-variation]').length")"; shot 4-series.png
A find role button click --name "Change template" >/dev/null; W 800; ask thread; A find role button click --name "Get 3 versions" >/dev/null; W 3000
log "thread: $(answer thread)"; W 12000; log "versions: $(js "document.querySelectorAll('[aria-pressed]').length")"; shot 5-thread.png
A find role tab click --name "Single posts" >/dev/null; W 1500; log "back to single: $(js "document.querySelectorAll('[data-variation]').length")"
A open $F/ideas/$ID >/dev/null; W 5000; shot 6-idea.png

log "## Edit in Write (SMA-113): the words are filled in, nothing is saved, Schedule and Publish are locked"
H=(-H "auth: $(cat $IDEAS_LOG/auth)" -H 'Content-Type: application/json')
posts() { $PG 'select count(*) from "Post" where "deletedAt" is null;'; }
off() { js "[...document.querySelectorAll('header button')].filter(b=>/Schedule|Publish|Add to queue/.test(b.innerText+(b.ariaLabel||''))).map(b=>(b.ariaLabel||b.innerText)+'='+(b.disabled?'off':'on')).join(', ')"; }
box() { js "document.querySelector('[data-write-part=\"0\"]').value.slice(0,${1:-40})"; }
V=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and output='single' and position=0;")
A open "$F/ideas/$ID/variations?view=single" >/dev/null; W 5000
A click "[data-variation='$V'] a" >/dev/null; W 7000
log "text: $(box), images: $(js "document.querySelectorAll('main img').length"), posts: $(posts)"; log "buttons: $(off)"; shot 8-write-locked.png
A press Control+Shift+Enter >/dev/null; W 1500; log "Ctrl+Shift+Enter: posts $(posts)"
for m in now next; do log "POST /compose $m with the same words: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $IDEAS_URL/compose -d "$(python3 -c "import json;v=json.load(open('variations.json'))['single'][0]['parts'];print(json.dumps({'parts':[{'text':v[0]}],'mode':'$m','variationId':'$V'}))")" | cut -c1-190)"; done; log "posts: $(posts)"
log "N leaves no words behind:"; A eval "document.activeElement.blur()" >/dev/null; A press n >/dev/null; W 1500; log "   box: $(box), url: $(js "location.search")"
A open "$F/write?idea=$ID&variation=$V" >/dev/null; W 6000
A focus '[data-write-part="0"]' >/dev/null; A press Control+End >/dev/null; A type '[data-write-part="0"]' " For now." >/dev/null; W 3500
log "after an edit: $(off), posts: $(posts), linked: $($PG "select count(*) from \"IdeaVariation\" where id='$V' and \"usedPostId\" is not null;"), column: $($PG "select status from \"Idea\" where id='$ID';")"; shot 9-write-edited.png
log "the same variation from another tab: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $IDEAS_URL/compose -d '{"parts":[{"text":"second"}],"mode":"draft","variationId":"'$V'"}'), posts: $(posts)"
P=$($PG "select \"usedPostId\" from \"IdeaVariation\" where id='$V';")
log "## Back on the card: his text, Schedule unlocked, the dialog queues it with the text as it is now"
A open "$F/ideas/$ID/variations?view=single" >/dev/null; W 5000; shot 10-single-edited.png
curl -s -o /dev/null "${H[@]}" -X POST $IDEAS_URL/compose -d '{"postId":"'$P'","parts":[{"text":"Edited again in another tab"}],"mode":"draft"}'
A click "[data-variation='$V'] button" >/dev/null; W 1500; shot 11-schedule.png
A find role button click --name "Next slot" >/dev/null; W 1500; A eval "[...document.querySelectorAll('dialog[open] button')].find(b=>/Schedule|Add to queue/.test(b.innerText)&&!b.disabled)?.click()" >/dev/null; W 3000
log "state: $($PG "select state||' '||content from \"Post\" where id='$P';"), badge: $(js "document.querySelector('[data-variation=\"$V\"] h2').innerText.replace(/\\n+/g,' ')")"

log "## New draft right after an edit, before the autosave: nothing is lost"
V2=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and output='single' and position=3;")
A open "$F/write?idea=$ID&variation=$V2" >/dev/null; W 6000; A focus '[data-write-part="0"]' >/dev/null; A press Control+End >/dev/null; A type '[data-write-part="0"]' " Quick." >/dev/null; A eval "[...document.querySelectorAll('nav a, nav button')].find(e=>e.innerText.startsWith('New draft')).click()" >/dev/null; W 4000
log "his text: $($PG "select right(content,12) from \"Post\" where id=(select \"usedPostId\" from \"IdeaVariation\" where id='$V2');"), linked: $($PG "select \"usedPostId\" is not null from \"IdeaVariation\" where id='$V2';")"
log "## A series: two edited, scheduled on their days; an unedited draft can't be moved into a slot"
for n in 0 1; do S=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and output='series' and position=$n;"); A open "$F/write?idea=$ID&variation=$S" >/dev/null; W 6000; A focus '[data-write-part="0"]' >/dev/null; A press Control+End >/dev/null; A type '[data-write-part="0"]' " Day $((n+1))." >/dev/null; W 3500; log "day $((n+1)) images: $(js "document.querySelectorAll('[data-write-part]').length") box, $($PG "select json_array_length(coalesce(image,'[]')::json) from \"Post\" p join \"IdeaVariation\" v on v.\"usedPostId\"=p.id where v.id='$S';") images"; done
U=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and output='series' and position=2;")
D=$(curl -s "${H[@]}" -X POST $IDEAS_URL/compose -d "$(python3 -c "import json;v=json.load(open('variations.json'))['series'][2]['parts'];print(json.dumps({'parts':[{'text':v[0]}],'mode':'draft','variationId':'$U'}))")" | python3 -c 'import json,sys;print(json.load(sys.stdin)["postId"])')
log "PUT /compose/:id/slot on the unedited one: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X PUT $IDEAS_URL/compose/$D/slot -d '{"position":"next"}' | cut -c1-190)"
A open "$F/ideas/$ID/variations?view=series" >/dev/null; W 6000; shot 12-series-edited.png
A find role button click --name "Schedule 2 edited" >/dev/null; W 6000
log "series: $($PG "select string_agg(v.position||' '||p.state||' '||to_char((r.\"plannedSlot\" at time zone 'UTC') at time zone 'America/Toronto','Dy Mon DD HH24:MI'),' / ' order by v.position) from \"IdeaVariation\" v join \"Post\" p on p.id=v.\"usedPostId\" join \"PostReview\" r on r.\"postId\"=p.id where v.output='series' and v.\"ideaId\"='$ID';")"; shot 13-series-scheduled.png

log "## Thread: changing one post unlocks it"
T=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and output='thread' and position=0;")
A open "$F/write?idea=$ID&variation=$T" >/dev/null; W 6000; log "boxes: $(js "document.querySelectorAll('[data-write-part]').length"), $(off)"
A focus '[data-write-part="2"]' >/dev/null; A press Control+End >/dev/null; A type '[data-write-part="2"]' " Yep." >/dev/null; W 3500; log "after one edit: $(off)"
A open "$F/ideas/$ID/variations?view=thread" >/dev/null; W 5000; shot 14-thread-edited.png

log "## Publish (to the fake X): the idea is done once its post is out"
ALL=$ID; ID=$($PG "select id from \"Idea\" where title like '138 GB%';")
curl -s -o /dev/null "${H[@]}" -X POST $IDEAS_URL/ideas/$ID/variations-request -d '{"template":"build_log"}'; answer single >/dev/null
V=$($PG "select id from \"IdeaVariation\" where \"ideaId\"='$ID' and position=1;")
A open "$F/write?idea=$ID&variation=$V" >/dev/null; W 6000; A focus '[data-write-part="0"]' >/dev/null; A press Control+End >/dev/null; A type '[data-write-part="0"]' " Mine." >/dev/null; W 3000
log "column while editing: $($PG "select status from \"Idea\" where id='$ID';")"
A press Control+Shift+Enter >/dev/null; W 40000
log "post: $($PG "select state from \"Post\" where id=(select \"usedPostId\" from \"IdeaVariation\" where id='$V');"), column: $($PG "select status from \"Idea\" where id='$ID';"), calls to the fake X: $(grep -c 'POST /2/tweets' $IDEAS_LOG/x-calls.log)"
log "get_idea as Social sees it: $(curl -s -H "Authorization: $KEY" $IDEAS_URL/public/v1/ideas/$ID | python3 -c 'import json,sys;print([(v["post"]["state"],v["post"]["edited"],v["post"]["parts"][0][-22:]) for v in json.load(sys.stdin)["variations"] if v["post"]])')"
A open $F/ideas >/dev/null; W 5000; shot 15-board.png; ID=$ALL
A set viewport 390 844 >/dev/null; A open "$F/ideas/$ID/variations?view=thread" >/dev/null; W 5000; shot 7-phone.png
A close >/dev/null
