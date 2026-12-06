#!/usr/bin/env bash
# SMA-74 on the throwaway sma74 stack (env.sh, setup.sh): backend (:3974) and
# the real orchestrator worker from this branch, fake-x.js preloaded (nothing
# reaches X). Needs ORG, API_KEY and AUTH from setup.sh. The desk route
# (SMA-79's POST /compose) isn't built yet, so a desk save is played as it
# will run: the post is saved through the API, then driver.js calls the real
# ReviewsService.saveComposeCard with the nominal slot. Day: tomorrow in ET.
cd "$(dirname "$0")"; . ./env.sh; unset NODE_OPTIONS
U=http://localhost:3974
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
D=$(TZ=America/Toronto date -d tomorrow +%F)
TODAY=$(TZ=America/Toronto date +%F)
P="docker exec sma74-postgres psql -U sma74 -d sma74 -At -c"
T="docker exec sma74-temporal temporal --address 127.0.0.1:7233"
: > $FAKE_X_LOG
show() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch(e){console.log(s)}})"; }
code() { curl -s -o /tmp/sma74-body.json -w "HTTP %{http_code}\n" "$@"; show < /tmp/sma74-body.json; }
utc() { TZ=UTC date -d "TZ=\"America/Toronto\" $1" +%FT%T.000Z; }
compose() { node driver.js saveComposeCard "$ORG" "$1" "$2"; }
# POST /public/v1/posts, as the desk saves the post itself; prints the id
newpost() { # type date text
  curl -s -X POST "${K[@]}" $U/public/v1/posts -d "{\"type\":\"$1\",\"shortLink\":false,\"date\":\"$2\",\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"sma74-x\"},\"value\":[{\"content\":\"$3\",\"image\":[]}],\"settings\":{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\"}}]}" \
    | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s)[0].postId))"; }
row() { $P "select p.id, p.state, p.\"publishDate\", coalesce(p.\"releaseId\",'-'), r.status, r.\"plannedSlot\", coalesce(r.card,'-') from \"Post\" p left join \"PostReview\" r on r.\"postId\"=p.id where p.id='$1'"; }
cards() { # from to
  curl -s "${K[@]}" "$U/public/v1/reviews/range?from=$1&to=$2" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const c of [...j.posts,...j.replies])console.log(JSON.stringify({postId:c.postId,kind:c.kind,origin:c.origin,status:c.status,publishStatus:c.publishStatus,plannedSlotET:c.plannedSlotET,publishDateET:c.publishDateET,backfilled:c.backfilled,format:c.format,finalText:c.finalText,releaseId:c.releaseId}))})"; }

echo "## 0 existing cards on $D ET: a plan-day post (09:00 ET, format how_to) and a plan-replies reply, written before any compose card"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"sma74-x\",\"slot\":\"${D}T09:00:00\",\"variants\":{\"A\":\"Hook A from Social\",\"B\":\"Hook B from Social\"},\"format\":\"how_to\"}]}" > /dev/null
PD=$(node -e "console.log(require('/tmp/sma74-body.json').posts[0].postId)")
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[{\"integrationId\":\"sma74-x\",\"text\":\"Same here.\",\"targetPostId\":\"1996074100000000001\",\"targetUrl\":\"https://x.com/alicebuilds/status/1996074100000000001\",\"targetText\":\"Ship the boring version.\",\"authorHandle\":\"alicebuilds\",\"whyReply\":\"On topic\"}]}" > /dev/null
RP=$(node -e "console.log(require('/tmp/sma74-body.json').replies[0].postId)")
echo "plan-day card $PD, reply card $RP"

echo; echo "## 1 desk draft: saved as a draft for the 12:30 PM ET slot, then its card (nominal slot 12:30)"
DR=$(newpost draft "$(utc "$D 12:30")" "A draft I wrote in the desk")
compose $DR "$(utc "$D 12:30")"
row $DR

echo; echo "## 2 desk queue: the 2:30 PM ET slot posts at 2:41:23 PM ET (jitter); queued at that time, then its card with the nominal slot 2:30"
Q=$(newpost schedule "$(utc "$D 14:41:23")" "A post I queued from the desk")
compose $Q "$(utc "$D 14:30")"
row $Q

echo; echo "## 3 desk Post now: a draft, its card (nominal slot = now), then Post now; the worker publishes it through the fake X"
NOW_ISO=$(date -u +%FT%T.000Z)
N=$(newpost draft "$NOW_ISO" "A post I sent now from the desk")
compose $N "$NOW_ISO" > /dev/null
code -X POST "${S[@]}" $U/posts/$N/now -d '{}' > /dev/null
compose $N "$NOW_ISO"
for i in $(seq 1 60); do [ "$($P "select state from \"Post\" where id='$N'")" = PUBLISHED ] && break; sleep 2; done
row $N
echo "-- what X got:"; cat $FAKE_X_LOG
echo "-- the stats wake started for it:"
$T workflow list --query "WorkflowId='review-stats_$N'" -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const w of JSON.parse(s||'[]'))console.log(' ',w.execution.workflowId,w.type.name,w.status.replace('WORKFLOW_EXECUTION_STATUS_',''))})"
$T workflow show -w review-stats_$N -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const e=JSON.parse(s).events;for(const x of e){if(x.workflowExecutionStartedEventAttributes)console.log('  input',x.workflowExecutionStartedEventAttributes.input.payloads.map(p=>Buffer.from(p.data,'base64').toString()).join(' '));if(x.timerStartedEventAttributes)console.log('  timer',x.timerStartedEventAttributes.timerId,'fires in',x.timerStartedEventAttributes.startToFireTimeout)}})"
grep "Review stats wake started for post $N" /tmp/sma74-orchestrator.log | sed 's/^/  /'

echo; echo "## 4 /range $TODAY to $D: compose cards have origin compose, the nominal plannedSlotET and the jittered publishDateET; the others origin null"
cards $TODAY $D
echo "-- GET /public/v1/reviews?date=$D (get_review): origin on every card"
curl -s "${K[@]}" "$U/public/v1/reviews?date=$D&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const c of [...j.posts,...j.replies])console.log(' ',c.postId,c.kind||'post','origin='+c.origin,c.status,c.plannedSlot,c.publishDate)})"
echo "-- one compose card in full (range):"
curl -s "${K[@]}" "$U/public/v1/reviews/range?from=$D&to=$D&kind=post" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.stringify(JSON.parse(s).posts.find(p=>p.postId==='$Q'),null,1)))"

echo; echo "## 5 hook flip on the compose draft (PUT /reviews/:id/variant): refused"
code -X PUT "${S[@]}" $U/reviews/$DR/variant -d '{"variant":"A"}'
echo "-- the plan-day card still flips:"
code -X PUT "${S[@]}" $U/reviews/$PD/variant -d '{"variant":"B"}'

echo; echo "## 6 Approve day $D (dry run): the compose draft is refused, the queued compose post is already scheduled, the plan-day card would be scheduled"
code -X POST "${S[@]}" $U/reviews/approve-day -d "{\"date\":\"$D\",\"timezone\":\"America/Toronto\",\"dryRun\":true}"

echo; echo "## 7 plan-day can't re-plan, remove or replace compose cards"
echo "-- re-plan the compose draft by postId:"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"postId\":\"$DR\",\"integrationId\":\"sma74-x\",\"slot\":\"${D}T12:30:00\",\"variants\":{\"A\":\"Social rewrites it\"}}]}"
echo "-- remove it:"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"remove\":[\"$DR\"]}"
echo "-- a new plan-day post in its slot (12:30 PM ET, same channel):"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"sma74-x\",\"slot\":\"${D}T12:30:00\",\"variants\":{\"A\":\"Another post\"}}]}"
echo "-- replaceDay $D with only the plan-day post: the compose draft is skipped, not removed:"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"$D\",\"posts\":[{\"postId\":\"$PD\",\"integrationId\":\"sma74-x\",\"slot\":\"${D}T09:00:00\",\"variants\":{\"A\":\"Hook A from Social\",\"B\":\"Hook B from Social\"},\"format\":\"how_to\"}]}"
row $DR

echo; echo "## 8 saveComposeCard refuses a card that wasn't written in the desk (the plan-day card), and leaves it as it was"
compose $PD "$(utc "$D 09:00")"
row $PD

echo; echo "## 9 existing cards read as before: plan-day card and reply card, origin null"
cards $D $D | grep -E "$PD|$RP"

echo; echo "## 10 a drag on the board (PUT /reviews/:id/slot) can't move the compose draft"
code -X PUT "${S[@]}" $U/reviews/$DR/slot -d "{\"slot\":\"${D}T16:00:00\",\"timezone\":\"America/Toronto\"}"
row $DR

echo; echo "## 11 the board's editor saves the compose draft with new text and another date: the card takes the text as his text (no approvedText, still planned) and keeps its nominal slot"
code -X PUT "${S[@]}" $U/posts/$DR/date -d "{\"date\":\"$(utc "$D 12:44:10")\",\"action\":\"update\"}" > /dev/null
$P "update \"Post\" set content = '<p>A draft I rewrote in the classic editor</p>' where id = '$DR'" > /dev/null
code -X POST "${S[@]}" $U/reviews/$DR/editor-save
$P "select \"postId\", status, \"originalText\", coalesce(\"approvedText\",'(no approvedText)'), \"plannedSlot\", card from \"PostReview\" where \"postId\"='$DR'"
