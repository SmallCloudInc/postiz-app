#!/usr/bin/env bash
# The SMA-88 browser run: agent-browser (Chromium) as the local test user
# (seed.sh), signed in through the login form, on the throwaway stack (up.sh)
# with this branch's frontend (next dev :4288). Only /weekly. Dates are for
# 2026-12-06. Writes browser-run.txt and the numbered screenshots.
set -uo pipefail
cd "$(dirname "$0")"; . ./env.sh
OUT=browser-run.txt; F=$SMA88_FRONT; K=$(cat $SMA88_LOG/key)
python3 payloads.py $SMA88_LOG
A() { agent-browser --session sma88-run "$@"; }
X="document.querySelectorAll('nextjs-portal').forEach(e=>e.remove())"
shot() { A wait 700 >/dev/null; A eval "$X" >/dev/null; A screenshot "$PWD/$1" >/dev/null; }
# the page's own scroll area, opened up so one shot holds all of it
tall() { A set viewport ${3:-1440} $2 >/dev/null; shot $1; A set viewport 1440 900 >/dev/null; }
log() { echo "$*" | tee -a $OUT; }
push() { curl -s -o /dev/null -w '%{http_code}' -X PUT $SMA88_URL/public/v1/weekly-reviews/$1 -H "Authorization: $K" -H 'Content-Type: application/json' -d @$SMA88_LOG/$2.json; }
rows() { $PG 'select "weekStart", "verifiedImpressions", "verifiedFollowers", to_char("verifiedAsOf",'"'YYYY-MM-DD'"'), coalesce(left(md5(payload),8),'"'no payload'"') from "WeeklyReview" order by 1;' | sed 's/^/   /' | tee -a $OUT; }
go() { A open "$F/weekly$1" >/dev/null; A wait 5000 >/dev/null; }
progress() { A eval "[...document.querySelectorAll('main section[aria-label]')].map(e=>e.innerText.replace(/\\n/g,' ')).join(' / ')"; }
heads() { A eval "[...document.querySelectorAll('main h1, main h2, main [class*=dashed]')].map(e=>e.innerText.split('\\n')[0]).join(' | ')"; }
# types an entry into the box and saves it: impressions, followers, as of
I="main form .grid > div"
at() { A eval "(()=>{const r=document.querySelector('$1').getBoundingClientRect();return Math.round(r.left+$2)+' '+Math.round(r.top+r.height/2)})()" | tr -d '"'; }
# real keystrokes: the date is typed as MMDDYYYY from its first part
enter() {
  A eval "document.querySelector('main form').scrollIntoView({block:'center'})" >/dev/null
  if [ -n "${3:-}" ]; then
    read -r x y < <(at "main input[type=date]" 8); A mouse move $x $y >/dev/null; A mouse down >/dev/null; A mouse up >/dev/null
    for k in $(echo "${3:5:2}${3:8:2}${3:0:4}" | grep -o .); do A press $k >/dev/null; done
  fi
  for n in 1 2; do
    A focus "$I:nth-child($n) input" >/dev/null; A press Control+a >/dev/null; A press Backspace >/dev/null
    [ $n = 1 ] && v=$1 || v=$2; [ -n "$v" ] && A keyboard type "$v" >/dev/null
  done
  A click "main form button[type=submit]" >/dev/null; A wait 2000 >/dev/null
}
said() { A eval "[...document.querySelectorAll('main form [role=alert], [role=status][aria-live=polite]')].map(e=>e.innerText.replace(/\\n?×/g,'').trim()).filter(Boolean).join(' / ')"; }

: > $OUT
$PG 'delete from "WeeklyReview";' >/dev/null
log "# SMA-88 browser run $(date -u +%FT%TZ): agent-browser (Chromium) 1440x900, user sma88@example.com"
A set viewport 1440 900 >/dev/null
A open $F/auth/login >/dev/null; A wait 6000 >/dev/null
A fill "input[name=email]" sma88@example.com >/dev/null; A fill "input[name=password]" sma88-local-only-1 >/dev/null
A find role button click --name "Sign in" >/dev/null; A wait 7000 >/dev/null

log "## Nothing yet: no review, no entry"
go ""; A errors --clear >/dev/null
log "headings: $(heads)"; log "progress: $(progress)"
shot 1-empty.png

log "## AC: a week with only the box filled still shows progress"
enter "201,345" 188; log "said: $(said)"; log "progress: $(progress)"; log "headings: $(heads)"; rows
shot 2-box-only.png

log "## AC: the box and Social's push never overwrite each other"
log "Social pushes the week (today's payload keys): $(push 2026-11-30 live)"; rows
go ""; log "headings (missing sections hidden): $(heads)"; log "progress: $(progress)"
tall 3-live-payload.png 1750
enter "203,000" 190; log "he saves again: $(said)"; rows
log "Social pushes again: $(push 2026-11-30 live)"; rows

log "## Snapshots: an entry goes to the week of its as-of day; the bar shows the latest, never a sum"
enter "90,500" 121 2026-11-15; log "said: $(said)"
enter "128,000" 140 2026-11-22; log "said: $(said)"
enter "166,200" 171 2026-11-29; log "said: $(said)"
rows; log "progress: $(progress)"
A eval "document.querySelector('main .overflow-y-auto').scrollTop=0" >/dev/null
shot 4-trend.png

log "## Refused entries"
enter "12k" 1; log "said: $(said)"
enter "" "" 2026-11-01; log "said: $(said)"
enter 1 1 2026-12-20; log "said: $(said)"; rows

log "## Another day of the same week starts empty; clearing both figures removes an entry"
go ""; read -r x y < <(at "main input[type=date]" 8); A mouse move $x $y >/dev/null; A mouse down >/dev/null; A mouse up >/dev/null
for k in 1 2 0 3 2 0 2 6; do A press $k >/dev/null; done
log "Dec 3: $(A eval "JSON.stringify([...document.querySelectorAll('main form input')].map(e=>e.value))") $(A eval "document.querySelector('main form > p').innerText")"
enter "80,000" 110 2026-11-08; log "said: $(said)"; enter "" "" 2026-11-08; log "said: $(said)"; rows; log "progress: $(progress)"

log "## Every section (week of Nov 23), and AC: a post made in the X app links by tweet"
log "push: $(push 2026-11-23 full)"; go "?week=2026-11-23"
log "headings: $(heads)"
log "table wider than its box: $(A eval "(()=>{const r=document.querySelector('main [role=region]');return r.scrollWidth>r.clientWidth})()")"
log "links: $(A eval "JSON.stringify([...document.querySelectorAll('main table a')].map(a=>a.innerText+' -> '+a.getAttribute('href')))")"
tall 5-every-section.png 2300
A eval "document.querySelector('main svg[role=img][aria-label^=Public]').scrollIntoView({block:'center'})" >/dev/null
read -r x y < <(at "main svg[aria-label^=Public] g:nth-of-type(2) rect" 20); A mouse move $x $y >/dev/null; shot 6-chart-hover.png

log "## Pager: previous week has only an entry; a day that isn't a Monday opens its week; a bad date opens the newest"
A find role button click --name "Previous week" >/dev/null; A wait 2500 >/dev/null
log "$(A get url): $(heads)"; log "progress: $(progress)"
go "?week=2026-11-26"; log "?week=2026-11-26: $(A eval "document.querySelector('h1').innerText")"
go "?week=2026-02-31"; log "?week=2026-02-31: $(A eval "document.querySelector('h1').innerText")"

log "## Sections of the wrong shape are hidden, and a link that isn't X's is dropped"
log "push: $(push 2026-11-09 odd)"; go "?week=2026-11-09"; log "headings: $(heads)"
log "links: $(A eval "document.querySelectorAll('main table a').length")"

log "an empty payload: $(echo '{"payload":{}}' > $SMA88_LOG/none.json; push 2026-11-02 none)"; go "?week=2026-11-02"; log "headings: $(heads)"

log "## Phone"
A set viewport 390 844 >/dev/null; go "?week=2026-11-23"
log "page wider than the screen: $(A eval "document.querySelector('main .overflow-y-auto').scrollWidth > 390")"
tall 7-phone.png 3300 390
log "page errors: $(A errors)"

log "## Social's read (API key, what get_weekly_review calls)"
curl -s $SMA88_URL/public/v1/weekly-reviews/2026-11-30 -H "Authorization: $K" | python3 -c 'import json,sys;r=json.load(sys.stdin);r["payload"]=f"({len(r["payload"])} keys)";[r.pop(k) for k in("id","createdAt","updatedAt")];print(json.dumps(r,indent=1))' | tee -a $OUT
log "a push can't send a figure: $(curl -s -X PUT $SMA88_URL/public/v1/weekly-reviews/2026-11-30 -H "Authorization: $K" -H 'Content-Type: application/json' -d '{"payload":{},"verifiedImpressions":1}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["message"])')"
log "the overview with the API key: $(curl -s -o /dev/null -w '%{http_code}' $SMA88_URL/weekly-reviews -H "Authorization: $K")"
A close >/dev/null
