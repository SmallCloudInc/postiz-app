#!/usr/bin/env bash
# SMA-77 on a throwaway local stack: sma77-postgres, sma77-redis,
# sma77-temporal (start-dev), the backend (:3977) and the real orchestrator
# worker built from this branch, both with fake-x.js preloaded (nothing
# reaches X; every call X would get is in $FAKE_X_LOG). STRIP_LINKS_FROM_X_POSTS
# on, as on forge. One throwaway user, channels from setup.sh. Needs API_KEY.
cd "$(dirname "$0")"; . ./env.sh; unset NODE_OPTIONS
U=http://localhost:3977
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
P="docker exec sma77-postgres psql -U sma77 -d sma77 -At -c"
QUOTED=1996069100000000001
: > $FAKE_X_LOG
show() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch(e){console.log(s)}})"; }
code() { curl -s -o /tmp/sma77-body.json -w "HTTP %{http_code}\n" "$@"; show < /tmp/sma77-body.json; }
postid() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s)[0].postId))" < /tmp/sma77-body.json; }
post() { $P "select p.id, p.state, replace(p.content, E'\n', ' '), coalesce(p.\"releaseId\",'-'), coalesce(p.\"releaseURL\",'-'), coalesce(p.settings,'-') from \"Post\" p where p.id='$1'"; }
published() { for i in $(seq 1 60); do [ "$($P "select state from \"Post\" where id='$1'")" = PUBLISHED ] && break; sleep 2; done; }
# integration, type, content, settings JSON
create() { code -X POST "${K[@]}" $U/public/v1/posts -d "{\"type\":\"$2\",\"shortLink\":false,\"date\":\"$(date -u -d '+1 hour' +%FT%T.000Z)\",\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"$1\"},\"value\":[{\"content\":\"$3\",\"image\":[]}],\"settings\":$4}]}"; }
echo "post id | state | content | releaseId | releaseURL | settings"

echo "## 1 a quote post, published now through POST /public/v1/posts (with a link in the text, STRIP_LINKS_FROM_X_POSTS on)"
create sma77-x now "My take: ship the boring version first. Notes: https://smallcloud.ai/blog/boring" "{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\",\"quote_tweet_id\":\"$QUOTED\"}"
Q=$(postid); published $Q; post $Q
echo "-- what X got: quote_tweet_id $QUOTED, the link stripped from the text only:"; cat $FAKE_X_LOG

echo; echo "## 2 the same post without quote_tweet_id is a plain tweet"
: > $FAKE_X_LOG
create sma77-x now "Plain post, no quote" '{"__type":"x","who_can_reply_post":"everyone"}'
N=$(postid); published $N; post $N
echo "-- what X got (no quote_tweet_id):"; cat $FAKE_X_LOG

echo; echo "## 3 a quote_tweet_id that is not a tweet id (a URL) is refused, nothing saved, nothing sent"
: > $FAKE_X_LOG
create sma77-x now "Bad quote id" '{"__type":"x","who_can_reply_post":"everyone","quote_tweet_id":"https://x.com/someone/status/1996069100000000001"}'
echo "-- X calls: $(wc -l < $FAKE_X_LOG)"

echo; echo "## 4 other providers ignore it: a LinkedIn draft with quote_tweet_id in its settings"
create sma77-li draft "LinkedIn post with a stray quote_tweet_id" "{\"__type\":\"linkedin\",\"post_as_images_carousel\":false,\"quote_tweet_id\":\"$QUOTED\"}"
L=$(postid 2>/dev/null); [ -n "$L" ] && post $L
echo "-- no provider other than X reads quote_tweet_id:"
grep -rln quote_tweet_id ../../../libraries ../../../apps --include=*.ts --include=*.tsx | grep -v -e '\.spec\.ts$' -e '/dist/' | sed 's#^\.\./\.\./\.\./#  #'

echo; echo "## 5 a quote draft, published later with Post now (the browser run clicks this one)"
create sma77-x draft "Quote draft: the deploy script you are embarrassed by is the one that works." "{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\",\"quote_tweet_id\":\"$QUOTED\"}"
D=$(postid); post $D; echo "DRAFT_ID=$D" > /tmp/sma77-draft-id
