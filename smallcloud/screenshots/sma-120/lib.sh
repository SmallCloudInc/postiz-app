# Shared by before.sh and run.sh. The stack is ../ideas (up.sh, seed.sh,
# pr2/seed-ideas.sh, guard-proof.sh), with this branch's next dev on 4285.
cd "$(dirname "${BASH_SOURCE[0]}")"; . ../ideas/env.sh
F=$IDEAS_FRONT; KEY=$(cat $IDEAS_LOG/key); H=(-s -o /dev/null -H "auth: $(cat $IDEAS_LOG/auth)" -H 'Content-Type: application/json')
A() { timeout 90 agent-browser --session sma-120 "$@" 2>&1 | grep -v "Chrome 1\|launched browser"; }
W() { A wait $1 >/dev/null; }
js() { A eval "$1"; }
shot() { W 700; js "document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
idea() { $PG "select id from \"Idea\" where title like '$1%';"; }
request() { curl "${H[@]}" -X POST $IDEAS_URL/ideas/$ID/variations-request -d "{\"template\":\"$1\"}"; }
# Grok Bot's answer, pushed with the API key
answer() { curl -s -o /dev/null -w '%{http_code}' -X POST $IDEAS_URL/public/v1/ideas/$ID/variations -H "Authorization: $KEY" -H 'Content-Type: application/json' -d "$(python3 -c "import json,sys;print(json.dumps({'requestId':sys.argv[1],'variations':json.load(open('../ideas/pr3/variations.json'))[sys.argv[2]]}))" "$($PG "select \"variationsRequestId\" from \"Idea\" where id='$ID';")" $1)"; }
go() { A open "$F/ideas/$ID/variations$1" >/dev/null; A wait 'main h1' >/dev/null; W 1500; }
login() {
  A close >/dev/null; A set viewport 1440 900 >/dev/null; A set media light >/dev/null
  A open $F/auth/login >/dev/null; A wait 'input[name=email]' >/dev/null; W 3000
  A fill 'input[name=email]' ideas@example.com >/dev/null; A fill 'input[name=password]' ideas-local-only-1 >/dev/null
  A find role button click --name "Sign in" >/dev/null; W 9000
}
# what the page shows: tabs (the selected one in brackets), heading, cards, waiting, empty, focus
state() { js "(()=>{const q=s=>[...document.querySelectorAll(s)];const a=document.activeElement;return 'tabs: '+(q('main [role=tab]').map(t=>t.ariaSelected==='true'?'['+t.innerText+']':t.innerText).join(' ')||'none')+' | '+document.querySelector('main h1')?.innerText+' | cards '+q('main [data-variation]').length+' | waiting '+/Writing variations|No answer yet/.test(document.querySelector('main').innerText)+' | empty '+/Nothing here yet/.test(document.querySelector('main').innerText)+' | focus '+a.tagName.toLowerCase()+(a.ariaLabel?' '+a.ariaLabel:a===document.body?'':' '+a.innerText.slice(0,20))+' | '+location.search})()"; }
