#!/usr/bin/env bash
# The SMA-104 browser run: agent-browser (Chromium) as the seeded local user on
# the throwaway stack. Only /replies. The browser resolves no host but
# localhost, so it can't reach X either; widgets.js is widgets-stub.js.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA104_FRONT; X=$SMA104_LOG/x-calls.log
A() { agent-browser --session sma104-run --args $'--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost\n--disable-quic' "$@"; }
shot() { A wait 500 >/dev/null; A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot ${2:-} "$PWD/$1" >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
states() { A eval "JSON.stringify([...document.querySelectorAll('[data-reply-item]')].map(e=>(e.querySelector('[data-post-embed]')?.dataset.postEmbed||'none')+': '+(e.querySelector('[data-post-embed]')?.innerText||'').replace(/\\n+/g,' | ').slice(0,90)))"; }
dialog() { A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' | ')||'no dialog'"; }
item() { $PG "select id from \"ResearchItem\" where payload like '%\"authorHandle\":\"$1\"%';"; }
row() { echo "[data-reply-item='$(item $1)']"; }
at() { A eval "document.querySelector(\"$(row $1)\").scrollIntoView({block:'start'})" >/dev/null; }
stored() { $PG "select (payload::json->>'authorHandle')||' '||i.status||' '||coalesce(p.state::text,'no post') from \"ResearchItem\" i left join \"Post\" p on p.id=i.\"usedPostId\" order by 1;" | paste -sd, ; }
reads() { grep -c '"call":"syndication' $X; }
sent() { grep 'POST /2/tweets' $X | grep -vc 'guard check'; }

: > $OUT
log "# SMA-104 browser run $(date -u +%FT%TZ): agent-browser (Chromium) 1440x900, user sma104@example.com"
A close >/dev/null 2>&1; A open $F/auth/login >/dev/null; A set viewport 1440 900 >/dev/null; A wait 6000 >/dev/null
for h in platform.twitter.com api.x.com x.com pbs.twimg.com cdn.syndication.twimg.com; do log "browser fetch https://$h/: $(A eval "fetch('https://$h/',{mode:'no-cors'}).then(()=>'REACHED').catch(e=>'failed: '+e.message)")"; done
A fill "input[name=email]" sma104@example.com >/dev/null; A fill "input[name=password]" sma104-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 8000 >/dev/null

log "## widgets.js blocked: link cards, the composer works while the reads are pending"
A open $F/replies >/dev/null; A wait "[data-reply-item]" >/dev/null
A fill "$(row adak) textarea" 'typed while posts load' >/dev/null
log "early: $(states)"; log "box: $(A eval "document.querySelector('[data-reply-item] textarea')?.value")"
A wait 9000 >/dev/null; log "after: $(states)"
at miao; shot 1-fallback-link-card.png

log "## widgets.js stubbed"
A network route "https://platform.twitter.com/widgets.js" --body "$(cat widgets-stub.js)" >/dev/null
B=$(reads); A open $F/replies >/dev/null; A wait 12000 >/dev/null
log "states: $(states)"; log "stub calls: $(A eval "JSON.stringify(window.stubCalls)")"
log "syndication reads by this reload: $(( $(reads) - B )) (the failed and the unanswered one; the others are in Redis)"
log "Redis: $(docker exec sma104-redis sh -c 'for k in $(redis-cli --raw keys "sourcePost:*"); do echo "$k ttl $(redis-cli ttl $k)"; done' | paste -sd,)"
log "selected: $(A eval "document.querySelector('[data-reply-item][aria-current]')?.innerText.slice(0,30)")"
shot 2-post.png
A eval "[...document.querySelector(\"$(row adak)\").querySelectorAll('button')].find(b=>b.innerText==='Show more').click()" >/dev/null
log "Show more: full text $(A eval "document.querySelector(\"$(row adak)\").innerText.includes('END OF THE POST')"), button $(A eval "document.querySelector(\"$(row adak)\").querySelector('[aria-expanded]').innerText"), text height $(A eval "document.querySelector(\"$(row adak) article p\").parentElement.parentElement.offsetHeight")"
shot 3-show-more.png
log "long post: $(A eval "document.querySelector(\"$(row jreyes) article\").innerText.slice(-110)")"; at jreyes; shot 7-long-post.png
at miao; shot 4-official-embed-stub.png
sel() { A eval "document.querySelector('[data-reply-item][aria-current]')?.dataset.replyItem==='$(item $1)'"; }
A click "$(row miao) [aria-expanded]" >/dev/null; A wait 500 >/dev/null
log "one mouse click on an unselected row's Show more: $(A eval "document.querySelector(\"$(row miao) [aria-expanded]\").innerText"), its row selected $(sel miao)"
A eval "document.querySelector(\"$(row miao)\").scrollIntoView({block:'center'})" >/dev/null
A mouse move $(A eval "(()=>{const r=document.querySelector(\"$(row miao) iframe\").getBoundingClientRect();return Math.round(r.x+100)+' '+Math.round(r.y+200)})()" | tr -d '"') >/dev/null; A mouse down >/dev/null; A mouse up >/dev/null
cur() { A eval "(()=>{const l=[...document.querySelectorAll('[data-reply-item]')];return l.findIndex(e=>e.hasAttribute('aria-current'))+' of '+l.length+', focus on '+document.activeElement.tagName})()"; }
log "click on X's embed: row $(cur)"; A press k >/dev/null; A wait 300 >/dev/null; log "then k: row $(cur)"; A press j >/dev/null; A wait 300 >/dev/null; log "then j: row $(cur)"
A set viewport 390 844 >/dev/null; at adak; shot 6-phone.png; A set viewport 1440 900 >/dev/null

log "## Composer: Send now, Later, Dismiss"
A click "$(row adak) p" >/dev/null; A fill "$(row adak) textarea" 'The no button did more than any prompt.' >/dev/null
B=$(sent); A press Control+Enter >/dev/null; A wait 2500 >/dev/null; log "Ctrl+Enter: $(dialog)"; log "sent before confirm: $(( $(sent) - B ))"
A click "dialog[open] button[data-desk-autofocus]" >/dev/null; A wait 25000 >/dev/null; log "sent after confirm: $(( $(sent) - B )); $(grep 'POST /2/tweets' $X | tail -1)"
A eval "document.querySelector(\"$(row jreyes)\").click()" >/dev/null; A wait 500 >/dev/null
A fill "$(row jreyes) textarea" 'A queue asks one question: what goes next?' >/dev/null
A press Escape >/dev/null; A press l >/dev/null; A wait 2500 >/dev/null; log "L: $(dialog)"
A click "dialog[open] button[data-desk-autofocus]" >/dev/null; A wait 2500 >/dev/null
A eval "document.querySelector(\"$(row samdev)\").click()" >/dev/null; A wait 500 >/dev/null; A press x >/dev/null; A wait 2000 >/dev/null
log "stored: $(stored)"
A eval "[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('Done')).click()" >/dev/null; A wait 1500 >/dev/null; shot 5-done.png
log "X API reads to show a post: $(grep -c '"for":"post"' $X); syndication reads sent headers: $(grep '"call":"syndication' $X | grep -vc '"headers":\[\]')"
A close >/dev/null; cp $X x-calls.jsonl
