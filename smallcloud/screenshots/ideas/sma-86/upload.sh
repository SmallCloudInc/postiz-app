#!/usr/bin/env bash
# Library and Upload in the same picker, after run.sh: an upload is picked and
# added. Appends to browser-run.txt.
cd "$(dirname "$0")"; . ../env.sh; F=$IDEAS_FRONT
A() { timeout 60 agent-browser --session sma86-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }; log() { echo "$*" | tee -a browser-run.txt; }
D='dialog[open]'; sel() { A eval "document.querySelector('$D [role=tab][aria-selected=true]').innerText+', '+document.querySelector('$D').innerText.match(/\\d selected/)[0]+', focus: '+(document.activeElement.placeholder||document.activeElement.tagName)"; }
A set viewport 1440 900 >/dev/null; A open $F/auth/login >/dev/null; W 5000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null; A find role button click --name "Sign in" >/dev/null; W 6000
I=$($PG "select id from \"Idea\" where title like 'No notes%';"); log "## Library and Upload"
A open $F/ideas/$I >/dev/null; W 5000; A eval "[...document.querySelectorAll('[role=group] button')].find(b=>b.innerText==='Library').click()" >/dev/null; W 1500; log "Library button: $(sel)"
A eval "[...document.querySelectorAll('$D [role=tab]')].find(b=>b.innerText==='Upload').click()" >/dev/null; W 500
A upload "$D input[type=file]" "$PWD/1-idea.png" >/dev/null; W 5000; log "after an upload: $(sel)"
A eval "[...document.querySelectorAll('$D button')].find(b=>b.innerText==='Add to idea').click()" >/dev/null; W 2500; log "idea images: $($PG "select json_array_length(media::json) from \"Idea\" where id='$I';"), uploaded: $($PG 'select count(*) from "Media" where "originalName" is not null;')"
$PG "update \"Idea\" set media='[]' where id='$I';" >/dev/null; A close >/dev/null
