#!/usr/bin/env bash
# The SMA-102 browser run on the throwaway stack (up.sh, seed.sh,
# guard-proof.sh first), this branch's frontend on :4202. Only Publish, its
# Undo and the Queue status. Writes browser-run.txt and the screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
exec > >(tee browser-run.txt) 2>&1
F=$SMA102_FRONT; X=$SMA102_LOG/x-calls.log
H=(-H "auth: $(cat $SMA102_LOG/auth)" -H 'Content-Type: application/json')
A() { agent-browser --session sma102-run "$@"; }
shot() { A eval "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
toast() { A eval "[...document.querySelectorAll('.fixed[role=status]')].map(e=>e.innerText.replace(/\\n/g,' ').trim()).join(' / ')||'none'"; }
row() { A eval "[...document.querySelectorAll('[data-queue-publishing]')].map(e=>e.innerText.replace(/\\n+/g,' | ')).join(' // ')||'none'"; }
editor() { A eval "JSON.stringify({text:[...document.querySelectorAll('textarea')].map(e=>e.value),focused:document.activeElement?.dataset?.writePart??document.activeElement?.tagName,dialog:!!document.querySelector('dialog[open]'),url:location.pathname+location.search})"; }
sent() { grep 'POST /2/tweets' $X | grep -cF "$1"; }
db() { $PG "select p.state||' | card '||r.status||' | '||coalesce(p.\"releaseURL\",'no link') from \"Post\" p join \"PostReview\" r on r.\"postId\"=p.id where p.content like '%$1%';"; }
id() { $PG "select id from \"Post\" where content like '%$1%' order by \"createdAt\" desc limit 1;"; }
write() { A fill "textarea[data-write-part='0']" "$1" >/dev/null; }
button() { A eval "[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='$1').click()" >/dev/null; }
# ms from the press until the editor is empty, focused and writable
timer() { A eval "window.__ms=null;window.__go=()=>{const s=performance.now();const i=setInterval(()=>{const e=document.querySelector('textarea[data-write-part=\"0\"]');if(e&&!e.value&&!e.readOnly&&document.activeElement===e){window.__ms=Math.round(performance.now()-s);clearInterval(i)}},5)};document.addEventListener('$1',e=>{if($2)window.__go()},{capture:true,once:${3:-true}});1" >/dev/null; }
until_toast() { for i in $(seq 1 240); do toast | grep -q "$1" && return; A wait 250 >/dev/null; done; echo "   (no '$1' toast)"; }
until_row() { for i in $(seq 1 240); do row | grep -q "$1" && return; A wait 250 >/dev/null; done; echo "   (no '$1' row)"; }

echo "# SMA-102 browser run $(date -u +%FT%TZ), agent-browser (Chromium) 1440x900, user sma102@example.com"
A close >/dev/null 2>&1; A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 8000 >/dev/null
A fill "input[name=email]" sma102@example.com >/dev/null; A fill "input[name=password]" sma102-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 8000 >/dev/null
A open $F/queue >/dev/null; A wait 8000 >/dev/null
A open $F/write >/dev/null; A wait 8000 >/dev/null

echo; echo "## 1 Publish by click, typing the next post at once"
write 'First post, published with a click [slow]'
timer click "e.target.closest('button')?.innerText.trim()==='Publish'" false
button Publish; A wait 900 >/dev/null
echo "press to a clear, focused editor: $(A eval 'window.__ms') ms"; echo "editor: $(editor)"; echo "toast: $(toast)"
shot 1-after-publish-queued.png
A keyboard type 'The next post, typed right away' >/dev/null
echo "sent to X during the hold: $(sent 'First post')"
until_toast Sending; echo "toast: $(toast)"; shot 2-toast-sending.png
until_toast Posted; echo "toast: $(toast), link $(A eval "document.querySelector('.fixed[role=status] a')?.href")"; shot 3-toast-posted.png
echo "editor: $(editor)"; echo "db: $(db 'First post')"; echo "sent to X: $(sent 'First post')"

echo; echo "## 2 Publish with the shortcut pressed twice, then Undo while another post is being typed"
A open $F/write >/dev/null; A wait 5000 >/dev/null
write 'Second post, undone'
A press Control+Shift+Enter >/dev/null; A press Control+Shift+Enter >/dev/null; A wait 900 >/dev/null
echo "editor: $(editor)"; echo "toast: $(toast)"
A keyboard type 'Typed just before Undo' >/dev/null
button Undo; A wait 2500 >/dev/null
echo "editor: $(editor)"; echo "toast: $(toast)"; shot 4-undone.png
echo "db: $(db 'Second post')"; echo "the text typed before Undo: $(db 'Typed just before')"
A wait 14000 >/dev/null; echo "14s later, sent to X: $(sent 'Second post'), db: $(db 'Second post')"

echo; echo "## 3 Undo after the send started (API, as a late click)"
write 'Third post, undone too late [slow]'; button Publish
for i in $(seq 1 300); do [ "$(sent 'Third post')" = 1 ] && break; sleep 0.2; done
curl -s -w ' -> %{http_code}\n' "${H[@]}" -X POST $SMA102_URL/compose/$(id 'Third post')/undo
for i in $(seq 1 60); do db "Third post" | grep -q PUBLISHED && break; sleep 1; done; echo "db: $(db 'Third post')"; echo "undo once posted: $(curl -s -w ' -> %{http_code}' "${H[@]}" -X POST $SMA102_URL/compose/$(id 'Third post')/undo)"; echo "sent to X: $(sent 'Third post')"

echo; echo "## 4 The guard: the post is a draft again but its workflow was NOT ended"
A open $F/write >/dev/null; A wait 4000 >/dev/null
write 'Fourth post, workflow left running'; button Publish; A wait 1500 >/dev/null
$PG "update \"Post\" set state='DRAFT' where id='$(id 'Fourth post')';"
sleep 14; echo "sent to X: $(sent 'Fourth post'), db: $(db 'Fourth post')"

echo; echo "## 4b A stalled Undo: its write is open when the hold ends, and commits 16s later. The send waits for it, then doesn't send"
A open $F/write >/dev/null; A wait 4000 >/dev/null
write 'Stalled undo, committed late'; button Publish; A wait 1500 >/dev/null
$PG "begin; update \"Post\" set state='DRAFT' where id='$(id 'Stalled undo')'; select pg_sleep(16); commit;" >/dev/null
sleep 5; echo "sent to X: $(sent 'Stalled undo')"

echo; echo "## 4c Undo asked in time but stuck behind a lock until the hold is over: refused, the post goes out once"
A open $F/write >/dev/null; A wait 4000 >/dev/null
write 'Locked out undo'; button Publish; A wait 1000 >/dev/null; I=$(id 'Locked out undo')
$PG "begin; select id from \"Post\" where id='$I' for update; select pg_sleep(12); commit;" >/dev/null &
sleep 1; curl -s -w ' -> %{http_code}\n' "${H[@]}" -X POST $SMA102_URL/compose/$I/undo; wait $!
for i in $(seq 1 60); do db 'Locked out undo' | grep -q PUBLISHED && break; sleep 1; done; echo "sent to X: $(sent 'Locked out undo'), db: $(db 'Locked out undo')"

echo; echo "## 4d Autosave fires while Publish is still waiting for the server (2.5s answer): no second draft"
A open $F/write >/dev/null; A wait 4000 >/dev/null
A eval "const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(u?.url||u).endsWith('/compose')&&String(o?.body).includes('\"now\"'))await new Promise(d=>setTimeout(d,2500));return r};1" >/dev/null
write 'Slow server post'; button Publish; A wait 6000 >/dev/null
echo "posts with that text: $($PG "select count(*) from \"Post\" where content like '%Slow server post%';"), editor: $(editor)"

echo; echo "## 5 X refuses the post; Queue shows it live, then Retry"
A open $F/write >/dev/null; A wait 4000 >/dev/null
write 'Fifth post, refused once [refuse]'; button Publish
until_toast Failed; echo "toast: $(toast)"; shot 5-toast-failed.png
button 'View in Queue'; until_row Failed; A wait 1500 >/dev/null; echo "row: $(row)"; shot 6-queue-failed.png
A eval "[...document.querySelectorAll('[data-queue-publishing]')].find(e=>e.innerText.includes('Fifth')).querySelector('button').click()" >/dev/null; A wait 700 >/dev/null
echo "dialog: $(A eval "document.querySelector('dialog[open]')?.innerText.replace(/\\n+/g,' | ')")"; shot 7-queue-retry.png
A press Enter >/dev/null; for i in $(seq 1 60); do db "Fifth post" | grep -q PUBLISHED && break; sleep 1; done; A wait 2500 >/dev/null; echo "row, no reload: $(row)"; echo "db: $(db 'Fifth post')"

echo; echo "## 6 Queue follows a post without a reload"
A open $F/write >/dev/null; A wait 4000 >/dev/null
write 'Sixth post, watched from Queue [slow]'; button Publish; until_toast Queued; button 'View in Queue'
until_row Queued; echo "row: $(row)"; shot 8-queue-queued.png
until_row Sending; echo "row: $(row)"; shot 9-queue-sending.png
for i in $(seq 1 240); do row | grep -q 'Sending' || break; A wait 250 >/dev/null; done; echo "row: $(row)"; shot 10-queue-posted.png
A close >/dev/null
echo; echo "## Every send the fake X got"
grep 'POST /2/tweets' $X | tee x-calls.jsonl
