#!/usr/bin/env bash
# SMA-69 on a throwaway local stack: sma69-postgres, sma69-redis,
# sma69-temporal (start-dev), backend (:3969) and the real orchestrator
# worker from this branch, both with fake-x.js preloaded (nothing reaches X;
# every call X would get is in $FAKE_X_LOG). STRIP_LINKS_FROM_X_POSTS on, as
# on forge. One throwaway user, a fake X channel sma69-x. Needs AUTH (session
# JWT) and API_KEY. Day: today in ET.
cd "$(dirname "$0")"; . ./env.sh; unset NODE_OPTIONS
U=http://localhost:3969
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
D=$(TZ=America/Toronto date +%F)
P="docker exec sma69-postgres psql -U sma69 -d sma69 -At -c"
T="docker exec sma69-temporal temporal --address 127.0.0.1:7233"
: > $FAKE_X_LOG
show() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch(e){console.log(s)}})"; }
code() { curl -s -o /tmp/sma69-body.json -w "HTTP %{http_code}\n" "$@"; show < /tmp/sma69-body.json; }
xcalls() { echo "-- calls X got so far:"; cat $FAKE_X_LOG; }
post() { $P "select p.id, p.state, replace(p.content, E'\n', ' '), coalesce(p.\"releaseId\",'-'), coalesce(p.\"releaseURL\",'-'), coalesce(p.settings,'-'), coalesce(r.status,'-'), coalesce(r.flags,'-') from \"Post\" p left join \"PostReview\" r on r.\"postId\"=p.id where p.id='$1'"; }
replies() { curl -s "${S[@]}" "$U/reviews?date=$D&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const r of JSON.parse(s).replies)console.log(' ',r.postId,'@'+r.authorHandle,r.status,r.state,'flags='+JSON.stringify(r.flags),'releaseId='+r.releaseId,'releaseURL='+r.releaseURL,JSON.stringify(r.approvedText??r.originalText))})"; }
reply() { # handle target text
  echo "{\"integrationId\":\"sma69-x\",\"text\":$3,\"targetPostId\":\"$2\",\"targetUrl\":\"https://x.com/$1/status/$2\",\"targetText\":\"A post by @$1 about shipping small.\",\"authorHandle\":\"$1\",\"authorFollowers\":12000,\"whyReply\":\"On topic\"}"; }

echo "## 1 plan-replies ($D ET): alice (with a link), bob (his post is deleted: ...404), carol (X unreachable: ...503), dave (same post as alice)"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply alicebuilds 1996069100000000001 '"Same here, the boring version taught us more. Notes: https://smallcloud.ai/blog/boring"'),$(reply bobships 1996069100000000404 '"What did you cut first?"'),$(reply carolcodes 1996069100000000503 '"We tried that and went back."'),$(reply davedeploys 1996069100000000001 '"+1, the boring script wins. https://smallcloud.ai"' | sed 's#x.com/davedeploys/#x.com/alicebuilds/#')]}" > /dev/null
read A B C DV < <(show < /tmp/sma69-body.json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).replies.map(r=>r.postId).join(' ')))")
echo "A=$A B=$B C=$C D=$DV"
echo "the drafts keep their links (STRIP_LINKS_FROM_X_POSTS is on): post id | state | content | releaseId | releaseURL | settings | review status | flags"
post $A; post $DV

echo; echo "## 2 the inline editor's save keeps links too (PUT /reviews/:id/reply-text, session)"
code -X PUT "${S[@]}" $U/reviews/$A/reply-text -d '{"text":"Same here, the boring version taught us more.\nNotes: https://smallcloud.ai/blog/boring and the script: https://github.com/smallcloud/boring"}'
post $A

echo; echo "## 3 the API key can't send a reply: no such route on /public/v1"
code -X POST "${K[@]}" $U/public/v1/reviews/$A/send -d '{}'

echo; echo "## 4 Send, confirm step (dry run): what would go out, nothing sent"
code -X POST "${S[@]}" $U/reviews/$A/send -d '{"dryRun":true}'
post $A; xcalls

echo; echo "## 5 bob's post is deleted on X, carol's can't be reached: 422, nothing sent, both still drafts"
code -X POST "${S[@]}" $U/reviews/$B/send -d '{}'
code -X POST "${S[@]}" $U/reviews/$C/send -d '{}'
post $B; post $C; xcalls

echo; echo "## 6 Send alice's reply: QUEUE now, the worker publishes it as a reply to 1996069100000000001, links kept"
code -X POST "${S[@]}" $U/reviews/$A/send -d '{}'
for i in $(seq 1 60); do [ "$($P "select state from \"Post\" where id='$A'")" = PUBLISHED ] && break; sleep 2; done
post $A; xcalls
echo "-- GET /reviews and GET /public/v1/reviews (get_review) return the release fields:"
replies
curl -s "${K[@]}" "$U/public/v1/reviews?date=$D&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s).replies.find(r=>r.postId==='$A');console.log('  public:',r.postId,r.state,r.releaseId,r.releaseURL,'publishDate',r.publishDate)})"
echo "-- the stats wake started for the reply (reviewStatsWorkflow, same 1h / 24h / 7d windows):"
$T workflow list --query "WorkflowId='review-stats_$A'" -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const w of JSON.parse(s||'[]'))console.log(' ',w.execution.workflowId,w.type.name,w.status.replace('WORKFLOW_EXECUTION_STATUS_',''))})"
$T workflow show -w review-stats_$A -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const e=JSON.parse(s).events;for(const x of e){if(x.workflowExecutionStartedEventAttributes)console.log('  input',x.workflowExecutionStartedEventAttributes.input.payloads.map(p=>Buffer.from(p.data,'base64').toString()).join(' '));if(x.timerStartedEventAttributes)console.log('  timer',x.timerStartedEventAttributes.timerId,'fires in',x.timerStartedEventAttributes.startToFireTimeout)}})"
grep "Review stats wake started for post $A" /tmp/sma69-orchestrator.log | sed 's/^/  /'

echo; echo "## 7 a second Send on alice's card sends nothing"
code -X POST "${S[@]}" $U/reviews/$A/send -d '{}'

echo; echo "## 8 dave replies to the same post: the dry run says he already replied, the send is not blocked and the card is flagged"
code -X POST "${S[@]}" $U/reviews/$DV/send -d '{"dryRun":true}'
code -X POST "${S[@]}" $U/reviews/$DV/send -d '{}'
for i in $(seq 1 60); do [ "$($P "select state from \"Post\" where id='$DV'")" = PUBLISHED ] && break; sleep 2; done
replies

echo; echo "## 9 Approve day still leaves reply cards out (dry run)"
code -X POST "${S[@]}" $U/reviews/approve-day -d "{\"date\":\"$D\",\"timezone\":\"America/Toronto\",\"dryRun\":true}"

echo; echo "## 10 an ordinary X post is still link-stripped and can't be made a reply: a draft through POST /public/v1/posts with a link and both reply keys in its settings, then Post now (session)"
code -X POST "${K[@]}" $U/public/v1/posts -d "{\"type\":\"draft\",\"shortLink\":false,\"date\":\"$(date -u -d '+1 day' +%FT%T.000Z)\",\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"sma69-x\"},\"value\":[{\"content\":\"Ship the boring version first. https://smallcloud.ai/blog/boring\",\"image\":[]}],\"settings\":{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\",\"in_reply_to_tweet_id\":\"1996069100000000001\",\"__review_reply\":true}}]}"
PP=$(show < /tmp/sma69-body.json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s)[0].postId))")
echo "stored: link stripped, __review_reply dropped, in_reply_to_tweet_id kept but ignored:"; post $PP
code -X POST "${S[@]}" $U/posts/$PP/now
for i in $(seq 1 60); do [ "$($P "select state from \"Post\" where id='$PP'")" = PUBLISHED ] && break; sleep 2; done
post $PP
echo "-- the last call X got (a plain tweet: no reply, no link):"; tail -n 1 $FAKE_X_LOG

echo; echo "## 11 the settings route can't add the marker either: PUT /public/v1/posts/:id/settings with both reply keys on an X draft"
code -X POST "${K[@]}" $U/public/v1/posts -d "{\"type\":\"draft\",\"shortLink\":false,\"date\":\"$(date -u -d '+2 day' +%FT%T.000Z)\",\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"sma69-x\"},\"value\":[{\"content\":\"Settings route check\",\"image\":[]}],\"settings\":{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\"}}]}" > /dev/null
PS=$(show < /tmp/sma69-body.json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s)[0].postId))")
code -X PUT "${K[@]}" $U/public/v1/posts/$PS/settings -d '{"settings":{"in_reply_to_tweet_id":"1996069100000000001","__review_reply":true}}'
echo "stored settings (no __review_reply):"; post $PS
