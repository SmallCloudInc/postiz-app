#!/usr/bin/env bash
# The New idea text box as it opens: empty, then with kept text longer than the
# box. Writes browser-run.txt and two screenshots.
cd "$(dirname "$0")"; . ../env.sh; F=$IDEAS_FRONT; : > browser-run.txt
A() { timeout 60 agent-browser --session ideas-run "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }; log() { echo "$*" | tee -a browser-run.txt; }
box() { A eval "(()=>{const t=document.querySelector('dialog[open] textarea');return t.offsetHeight+'px high, text '+t.scrollHeight+'px, focused '+(document.activeElement===t)+', value '+JSON.stringify(t.value.slice(0,20))})()"; }
shot() { W 500; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
A close >/dev/null; A set viewport 1440 900 >/dev/null; A open $F/auth/login >/dev/null; W 6000
A fill "input[name=email]" ideas@example.com >/dev/null; A fill "input[name=password]" ideas-local-only-1 >/dev/null; A find role button click --name "Sign in" >/dev/null; W 7000
A open $F/ideas >/dev/null; W 9000
A press n >/dev/null; W 600; log "opened empty: $(box)"; shot 1-empty.png
A type "dialog[open] textarea" "Hello" >/dev/null; log "typed Hello: $(box)"
A fill "dialog[open] textarea" $'1\n2\n3\n4\n5\n6\n7\n8\n9' >/dev/null; A press Escape >/dev/null; W 400
A press n >/dev/null; W 600; log "reopened with 9 lines: $(box)"; shot 2-kept-text.png
A press Control+Enter >/dev/null; W 2000; log "created: $($PG 'select title from "Idea";')"
A open $F/write >/dev/null; W 6000; log "Write's box: $(A eval "document.querySelector('[data-write-part]').offsetHeight")px"
A close >/dev/null
