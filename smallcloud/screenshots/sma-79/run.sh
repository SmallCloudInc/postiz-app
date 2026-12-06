#!/usr/bin/env bash
# SMA-79 on the throwaway sma79-* stack (up.sh, seed.sh): every compose and
# queue route, signed in as the seeded user (session cookie, as the desk
# sends it), against this branch's backend and the real orchestrator worker.
# X is fake-x.cjs inside containers with no route out. Output: local-api-run.txt.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
S=(-H "auth: $(cat $SMA79_LOG/auth)" -H 'Content-Type: application/json')
K=(-H "Authorization: $(cat $SMA79_LOG/key)" -H 'Content-Type: application/json')
docker exec sma79-backend sh -c ': > /sma79-log/x-calls.log'
B=$SMA79_LOG/body.json
req() { # method path [body]
  curl -s -o $B -w "$1 $2 -> HTTP %{http_code}\n" -X "$1" "${S[@]}" "$SMA79_URL$2" ${3:+-d "$3"}
}
j() { jq -c "$@" $B; }
pid() { jq -r .postId $B; }
post() { $PG "select p.id, p.state, to_char(p.\"publishDate\" at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'), r.status, to_char(r.\"plannedSlot\" at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'), r.card from \"Post\" p left join \"PostReview\" r on r.\"postId\"=p.id where p.id='$1'"; }
queue() { req GET /compose/queue; j '[.posts[] | {postId, slotET, publishDate, locked}]'; }
# the post's workflow: status and when its scheduling timer fires, next to its publishDate
wf() {
  local status fire pd
  status=$($T workflow describe -w post_$1 -o json 2>/dev/null | jq -r '.workflowExecutionInfo.status // "none"')
  fire=$($T workflow show -w post_$1 -o json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const e=(JSON.parse(s).events||[]).find(e=>e.timerStartedEventAttributes);if(!e){console.log('-');return}const ms=parseFloat(e.timerStartedEventAttributes.startToFireTimeout)*1000;console.log(new Date(new Date(e.eventTime).getTime()+ms).toISOString())}catch(x){console.log('-')}})")
  pd=$($PG "select to_char(\"publishDate\" at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') from \"Post\" where id='$1'")
  echo "   workflow post_$1: $status, timer fires ~$fire, publishDate $pd"
}
TEXT() { printf '%s' "$1" | jq -Rs .; }
echo "now: $(date -u +%FT%TZ) ($(TZ=America/New_York date '+%a %b %-d %-I:%M %p ET'))"
echo "post id | state | publishDate | card status | card plannedSlot | card"

echo; echo "## 1 slots: today plus 6 days, free and taken. A post queued on the channel outside the desk (public API) takes its slot"
TODAY=$(TZ=America/New_York date +%F)
S13=$(TZ=UTC date -d "TZ=\"America/New_York\" $TODAY 13:00" +%FT%T.000Z)
curl -s -o $B -w "POST /public/v1/posts (queued at the 1:00 PM slot + 5 min) -> HTTP %{http_code}\n" -X POST "${K[@]}" $SMA79_URL/public/v1/posts \
  -d "{\"type\":\"schedule\",\"shortLink\":false,\"date\":\"$(date -u -d "$S13 + 5 minutes" +%FT%T.000Z)\",\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"sma79-x\"},\"value\":[{\"content\":\"Queued outside the desk\",\"image\":[]}],\"settings\":{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\"}}]}"
OUTSIDE=$(jq -r '.[0].postId' $B)
req GET /compose/slots
j '{timezone, integrationId, count: (.slots|length), days: ([.slots[].date]|unique), today: [.slots[] | select(.date=="'$TODAY'")]}'
req GET '/compose/slots?days=15'; j .message

echo; echo "## 2 a draft: two thread parts as plain text, media on the second part, a quote"
printf '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7\x35\x81\x84\x00\x00\x00\x00IEND\xaeB`\x82' > $SMA79_LOG/dot.png
MEDIA=$(curl -s -H "auth: $(cat $SMA79_LOG/auth)" -F "file=@$SMA79_LOG/dot.png" $SMA79_URL/media/upload-simple | jq -c '{id, path}')
echo "uploaded media: $MEDIA"
req POST /compose "{\"mode\":\"draft\",\"parts\":[{\"text\":$(TEXT $'Draft one: shipping the queue API\n\nLine three <b> & more')},{\"text\":\"Part two\",\"media\":[$MEDIA]}],\"quoteUrl\":\"https://x.com/someone/status/1996069100000000001\",\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
DRAFT=$(pid); j '{postId, state, cardStatus, slot, parts: [.parts[] | {text, media: (.media|length)}], settings}'
post $DRAFT
echo "-- stored HTML of each part:"; $PG "select content from \"Post\" where \"group\"=(select \"group\" from \"Post\" where id='$DRAFT') and \"deletedAt\" is null order by \"createdAt\""
wf $DRAFT

echo; echo "## 3 mode next: queued at the first free slot, jittered 3:00-17:59 after it; card scheduled; workflow sleeps until publishDate"
req POST /compose '{"mode":"next","parts":[{"text":"Queued A (next)"}],"settings":{"who_can_reply_post":"everyone"}}'
A=$(pid); j '{postId, state, cardStatus, slot, slotET, publishDate}'; post $A; wf $A

echo; echo "## 4 mode slot: the 4:00 PM slot; the 1:00 PM slot (taken outside the desk) and a time that is not a slot are 422"
S16=$(TZ=UTC date -d "TZ=\"America/New_York\" $TODAY 16:00" +%FT%T.000Z)
S20=$(TZ=UTC date -d "TZ=\"America/New_York\" $TODAY 20:00" +%FT%T.000Z)
req POST /compose "{\"mode\":\"slot\",\"slot\":\"$S16\",\"parts\":[{\"text\":\"Queued B (4 PM)\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
B_=$(pid); j '{postId, state, slotET, publishDate}'; wf $B_
req POST /compose "{\"mode\":\"slot\",\"slot\":\"$S13\",\"parts\":[{\"text\":\"Into a taken slot\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"; j .message
req POST /compose "{\"mode\":\"slot\",\"slot\":\"$(date -u -d "$S16 + 1 minute" +%FT%T.000Z)\",\"parts\":[{\"text\":\"Not a slot\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"; j .message
echo "-- nothing saved by the two refusals: $($PG "select count(*) from \"Post\" where content like '%Into a taken slot%' or content like '%Not a slot%'") posts"

echo; echo "## 5 links rule: STRIP_LINKS_FROM_X_POSTS strips his link from a desk post, quoteUrl becomes quote_tweet_id"
req POST /compose "{\"mode\":\"slot\",\"slot\":\"$S20\",\"parts\":[{\"text\":\"Queued C with a link https://smallcloud.ai/blog/queue\"}],\"quoteUrl\":\"https://twitter.com/someone/status/1996069100000000002?s=20\",\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
C=$(pid); j '{postId, slotET, parts: [.parts[].text], settings}'
req POST /compose '{"mode":"draft","parts":[{"text":"Bad quote"}],"quoteUrl":"https://example.com/someone/status/1"}'; j .message
req POST /compose '{"mode":"next","parts":[{"text":"No settings"}]}'; j .message

echo; echo "## 6 the queue, in slot order, and the slots it holds"
queue
req GET /compose/slots; j '[.slots[] | select(.date=="'$TODAY'") | {time, free, postId}]'

echo; echo "## 7 top: the draft takes the earliest queued slot, A, B and C move back one slot each, C to the next free slot after it (tomorrow 8:30 AM); every jitter re-rolled, every workflow restarted"
req PUT /compose/$DRAFT/slot '{"position":"top"}'; j '{postId, state, cardStatus, slotET, publishDate}'
queue
echo "-- distinct slots in the queue: $(jq '[.posts[].slot] | unique | length' $B) of $(jq '.posts | length' $B)"
for p in $DRAFT $A $B_ $C; do wf $p; done
echo "-- top of a queued post: C (now last) goes first, the others move back"
req PUT /compose/$C/slot '{"position":"top"}'; j '{postId, slotET}'
queue
echo "-- distinct slots in the queue: $(jq '[.posts[].slot] | unique | length' $B) of $(jq '.posts | length' $B)"

echo; echo "## 8 reorder: the ids must be exactly the first N queued posts"
Q=($(jq -r '.posts[].postId' $B))
req POST /compose/queue/reorder "{\"postIds\":[\"${Q[1]}\",\"${Q[2]}\"]}"; j '{message, queue}'
req POST /compose/queue/reorder "{\"postIds\":[\"${Q[0]}\",\"${Q[0]}\"]}"; j .message
req POST /compose/queue/reorder "{\"postIds\":[\"${Q[1]}\",\"${Q[0]}\",\"${Q[2]}\"]}"; j '[.posts[] | {postId, slotET, publishDate}]'
for p in ${Q[0]} ${Q[1]}; do wf $p; done

echo; echo "## 9 move to an exact slot, then to the next free slot"
S2030=$(TZ=UTC date -d "TZ=\"America/New_York\" $(TZ=America/New_York date -d tomorrow +%F) 10:30" +%FT%T.000Z)
req PUT /compose/$A/slot "{\"slot\":\"$S2030\"}"; j '{postId, slotET, publishDate}'; wf $A
req PUT /compose/$A/slot "{\"slot\":\"$S13\"}"; j .message
req PUT /compose/$A/slot '{"position":"next"}'; j '{postId, slotET, publishDate}'; wf $A
req PUT /compose/$A/slot "{\"slot\":\"$S2030\",\"position\":\"next\"}"; j .message

echo; echo "## 10 a post due within 2 minutes can't be moved, reordered, edited or unscheduled, and Top leaves it where it is (the first queued post's publishDate set to now + 90s in the database to play it)"
QL=($(curl -s "${S[@]}" $SMA79_URL/compose/queue | jq -r '.posts[].postId'))
L=${QL[0]}; LAST=${QL[$((${#QL[@]}-1))]}
ORIG=$($PG "select \"publishDate\" from \"Post\" where id='$L'")
$PG "update \"Post\" set \"publishDate\" = now() + interval '90 seconds' where id='$L'" >/dev/null
queue
req PUT /compose/$L/slot '{"position":"next"}'; j .message
req POST /compose/$L/unschedule; j .message
req POST /compose "{\"postId\":\"$L\",\"mode\":\"draft\",\"parts\":[{\"text\":\"Too late\"}]}"; j .message
req POST /compose/queue/reorder "{\"postIds\":[\"${QL[1]}\",\"${QL[0]}\"]}"; j .message
echo "-- top of the last post: the locked first post stays, the posts after it move back one slot each"
req PUT /compose/$LAST/slot '{"position":"top"}'; j '{postId, slotET}'
queue
echo "-- distinct slots in the queue: $(jq '[.posts[].slot] | unique | length' $B) of $(jq '.posts | length' $B)"
$PG "update \"Post\" set \"publishDate\" = '$ORIG' where id='$L'" >/dev/null

echo; echo "## 11 unschedule: back to a draft, card planned, workflow stopped, its slot free again"
SLOTA=$(curl -s "${S[@]}" $SMA79_URL/compose/queue | jq -r --arg id $A '.posts[] | select(.postId==$id) | .slot')
req POST /compose/$A/unschedule; j '{postId, state, cardStatus, slot}'
post $A; wf $A
req GET /compose/slots; j --arg s "$SLOTA" '[.slots[] | select(.slot==$s) | {date, time, free, postId}]'
req GET /compose/drafts; j '[.posts[] | {postId, state, cardStatus, parts: [.parts[].text]}]'
req POST /compose/$A/unschedule; j .message

echo; echo "## 12 delete: drafts only"
req DELETE /compose/$C; j .message
req DELETE /compose/$A; j .
$PG "select id, state, \"deletedAt\" is not null as deleted from \"Post\" where id='$A'"
echo "-- its card is gone: $($PG "select count(*) from \"PostReview\" where \"postId\"='$A'") cards"

echo; echo "## 13 update: a queued post saved in its own slot keeps its publish time"
BEFORE=$(post $B_); SB=$(curl -s "${S[@]}" $SMA79_URL/compose/queue | jq -r --arg id $B_ '.posts[] | select(.postId==$id) | .slot')
req POST /compose "{\"postId\":\"$B_\",\"mode\":\"slot\",\"slot\":\"$SB\",\"parts\":[{\"text\":\"Queued B, edited\"},{\"text\":\"and a second part\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
j '{postId, state, slotET, publishDate, parts: [.parts[].text]}'
echo "before: $BEFORE"; echo "after:  $(post $B_)"; wf $B_

echo; echo "## 13b a queued post saved into another slot: saved with type update, then one restart, timer at the new publishDate; saved as a draft: out of the queue"
req POST /compose "{\"postId\":\"$B_\",\"mode\":\"next\",\"parts\":[{\"text\":\"Queued B, edited\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
j '{postId, slotET, publishDate}'; echo "-- mode next on a queued post keeps its slot:"; wf $B_
S2120=$(TZ=UTC date -d "TZ=\"America/New_York\" $(TZ=America/New_York date -d '2 days' +%F) 12:30" +%FT%T.000Z)
req POST /compose "{\"postId\":\"$B_\",\"mode\":\"slot\",\"slot\":\"$S2120\",\"parts\":[{\"text\":\"Queued B, moved by a save\"}],\"settings\":{\"who_can_reply_post\":\"everyone\"}}"
j '{postId, state, slotET, publishDate}'; wf $B_
req POST /compose "{\"postId\":\"$B_\",\"mode\":\"draft\",\"parts\":[{\"text\":\"Queued B, back to a draft\"}]}"
j '{postId, state, cardStatus}'; wf $B_
req PUT /compose/$B_/slot "{\"slot\":\"$S2120\"}"; j '{postId, state, slotET, publishDate}'; wf $B_

echo; echo "## 14 Post now: draft, card, publishNow, card again; the worker publishes through the fake X: his link stripped, the quote link appended"
req POST /compose '{"mode":"now","parts":[{"text":"Posted now with a link https://smallcloud.ai/x"}],"quoteUrl":"https://x.com/i/status/1996069100000000003","settings":{"who_can_reply_post":"everyone"}}'
N=$(pid); j '{postId, state, cardStatus}'
for i in $(seq 1 60); do [ "$($PG "select state from \"Post\" where id='$N'")" = PUBLISHED ] && break; sleep 2; done
post $N
echo "-- what X got:"; grep 'POST /2/tweets' $SMA79_LOG/x-calls.log | jq -c '{call, text: .body.text, answered}'
echo "-- every X call in this run (fake-x log):"; jq -c '{call, refused}' $SMA79_LOG/x-calls.log | grep -v preload

echo; echo "## 15 the final queue and every workflow"
queue
for p in $(jq -r '.posts[].postId' $B) $OUTSIDE; do wf $p; done
