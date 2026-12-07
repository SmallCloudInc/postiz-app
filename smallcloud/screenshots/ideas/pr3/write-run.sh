#!/usr/bin/env bash
# Write with no idea, after pr3/run.sh: draft, New draft, reopen, queue,
# publish to the fake X. Appends to browser-run.txt.
cd "$(dirname "$0")"; . ../env.sh; F=$IDEAS_FRONT
A() { timeout 60 agent-browser --session ideas-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }; log() { echo "$*" | tee -a browser-run.txt; }
put() { A focus '[data-write-part="0"]' >/dev/null; A type '[data-write-part="0"]' "$1" >/dev/null; W 3000; }
st() { $PG "select coalesce((select state::text from \"Post\" where content like '%$1%' and \"deletedAt\" is null),'none')||' x'||(select count(*) from \"Post\" where content like '%$1%');"; }
A set viewport 1440 900 >/dev/null; A open $F/auth/login >/dev/null; W 5000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null; A find role button click --name "Sign in" >/dev/null; W 6000
log "## Ordinary Write, no idea"
A open $F/write >/dev/null; W 6000; put "Plain one"; log "saved: $(st 'Plain one')"
A eval "document.activeElement.blur()" >/dev/null; A press n >/dev/null; W 1500; log "N: box $(A eval "JSON.stringify(document.querySelector('[data-write-part=\"0\"]').value)")"
put "Plain two"; A press Control+Alt+Enter >/dev/null; W 3000; log "queued: $(st 'Plain two'), box $(A eval "JSON.stringify(document.querySelector('[data-write-part=\"0\"]').value)")"
put "Plain three"; A press Control+Shift+Enter >/dev/null; S=$SECONDS; until [[ $(st 'Plain three') != QUEUE* ]] || [ $((SECONDS-S)) -gt 90 ]; do sleep 1; done; log "published after $((SECONDS-S))s: $(st 'Plain three'), tweets with it: $(grep 'POST /2/tweets' $IDEAS_LOG/x-calls.log | grep -c 'Plain three'), first one still: $(st 'Plain one')"
A close >/dev/null
