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
A set viewport 390 844 >/dev/null; A open "$F/ideas/$ID/variations?view=thread" >/dev/null; W 5000; shot 7-phone.png
log "posts in the database: $($PG 'select count(*) from "Post";')"; A close >/dev/null
