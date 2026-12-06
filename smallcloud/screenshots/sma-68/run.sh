#!/usr/bin/env bash
# SMA-68 on a throwaway local stack (sma68-postgres, sma68-redis,
# sma68-temporal; backend from this branch on :3968, no orchestrator worker,
# so nothing can publish), STRIP_LINKS_FROM_X_POSTS=true as on forge. A fake
# X channel (sma68-x, no real token). Needs AUTH (session JWT), API_KEY and
# PSQL. Day: Mon 2026-12-07 ET.
U=http://localhost:3968
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
D=2026-12-07
show() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch(e){console.log(s)}})"; }
code() { curl -s -o /tmp/sma68-body.json -w "HTTP %{http_code}\n" "$@"; show < /tmp/sma68-body.json; }
board() { curl -s "${K[@]}" "$U/public/v1/reviews?date=$D&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('posts:');for(const p of j.posts)console.log(' ',p.postId,p.status,p.plannedSlot,JSON.stringify(p.variants.A));console.log('replies:');for(const r of j.replies)console.log(' ',r.postId,r.status,r.state,'@'+r.authorHandle,r.authorFollowers,JSON.stringify(r.approvedText??r.originalText))})"; }
reply() { # handle followers text why
  echo "{\"integrationId\":\"sma68-x\",\"text\":$3,\"targetPostId\":\"19960680000000000$1\",\"targetUrl\":\"https://x.com/$1/status/19960680000000000$1\",\"targetText\":\"A post by @$1 about shipping small.\",\"authorHandle\":\"@$1\",\"authorFollowers\":$2,\"whyReply\":$4}"; }
ids() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log((JSON.parse(s).replies||[]).map(r=>r.postId).join(' ')))"; }

echo "## 1 a planned post (plan-day, 9:30 ET) and three reply suggestions (plan-replies)"
curl -s -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"sma68-x\",\"slot\":\"${D}T09:30:00\",\"variants\":{\"A\":\"Ship the boring version first.\",\"B\":\"Boring first, clever later.\"}}]}" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('plan-day:',JSON.parse(s).posts.map(p=>p.postId+' '+p.status).join()))"
LONG=$(node -e "console.log(JSON.stringify('Long post (note_tweet). '.repeat(40).trim()))")
BODY="{\"date\":\"$D\",\"replies\":[$(reply alice 12400 '"Same here: the boring version taught us more than the clever one. Notes at https://smallcloud.ai/blog/boring"' '"Big builder audience, on-topic, early in the thread"'),$(reply bob 5100 '"What did you cut first?"' '"Asks a question we answered last week"'),$(reply carol 88000 '"We tried that and went back."' '"Highest reach of the day"' | sed "s/\"A post by @carol about shipping small.\"/$LONG/")]}"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "$BODY"
read R1 R2 R3 < <(show < /tmp/sma68-body.json | ids)
echo "R1=$R1 R2=$R2 R3=$R3"

echo; echo "## 2 the day: the post in posts, the replies in replies. alice's link was stripped from the draft (STRIP_LINKS_FROM_X_POSTS), kept in plannedText"
board
curl -s "${K[@]}" "$U/public/v1/reviews?date=$D&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s).replies[0];console.log(JSON.stringify(r,null,1))})"

echo; echo "## 3 one request, every problem in one 422 and nothing written: 3 new replies (6 > 5), an unknown channel, a post card removed as a reply; then a post card re-planned as a reply"
POST_ID=$($PSQL -Atc "select \"postId\" from \"PostReview\" where card is null limit 1")
BAD="{\"date\":\"$D\",\"replies\":[$(reply dan 6000 '"One"' '"why"'),$(reply erin 7000 '"Two"' '"why"' | sed 's/sma68-x/nope/'),$(reply fay 8000 '"Three"' '"why"')],\"remove\":[\"$POST_ID\"]}"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "$BAD"
$PSQL -Atc "select count(*) || ' cards' from \"PostReview\""
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply fay 8000 '"Three"' '"why"' | sed "s/^{/{\"postId\":\"$POST_ID\",/")]}"

echo; echo "## 4 a past date is refused"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"2026-12-01\",\"replies\":[$(reply gus 6000 '"x"' '"y"')]}"

echo; echo "## 5 re-plan R1 by id (keeps its id), remove R3"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply alice 12500 '"Same here, the boring version taught us more."' '"Still the best fit today"' | sed "s/^{/{\"postId\":\"$R1\",/")],\"remove\":[\"$R3\"]}"
board

echo; echo "## 6 plan-day can't touch reply cards; hook flip and drag refuse them"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"remove\":[\"$R1\"],\"posts\":[{\"postId\":\"$R2\",\"integrationId\":\"sma68-x\",\"slot\":\"${D}T11:00:00\",\"variants\":{\"A\":\"x\"}}]}"
code -X PUT "${S[@]}" $U/reviews/$R1/variant -d '{"variant":"B"}'
code -X PUT "${S[@]}" $U/reviews/$R1/slot -d "{\"slot\":\"${D}T15:00:00\",\"timezone\":\"America/Toronto\"}"

echo; echo "## 7 Approve day (dry run) only sees the post card"
code -X POST "${S[@]}" $U/reviews/approve-day -d "{\"date\":\"$D\",\"timezone\":\"America/Toronto\",\"dryRun\":true}"

echo; echo "## 8 the calendar (GET /posts for the week) leaves out the post card and the reply drafts; a plain draft (no card) is the control"
curl -s -X POST "${K[@]}" $U/public/v1/posts -d '{"type":"draft","shortLink":false,"date":"2026-12-08T15:00:00Z","tags":[],"posts":[{"integration":{"id":"sma68-x"},"value":[{"content":"A plain draft, no card","image":[]}],"settings":{"__type":"x","who_can_reply_post":"everyone"}}]}' >/dev/null
curl -s "${S[@]}" "$U/posts?startDate=2026-12-07T05:00:00Z&endDate=2026-12-14T04:59:59Z" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('calendar posts:',(j.p||j.posts||[]).map(p=>(p.id||p.i)+' '+JSON.stringify(p.content||p.c||'')).join(', ')||'(none)')})"

echo; echo "## 8b the inline editor (session only): saves R1's draft as a draft, keeps the original, reply cards only"
code -X PUT "${K[@]}" $U/public/v1/reviews/$R1/reply-text -d '{"text":"x"}'
code -X PUT "${S[@]}" $U/reviews/$R1/reply-text -d '{"text":"Same here, the boring version taught us more.\n\nThe clever one taught us what to delete."}'
code -X PUT "${S[@]}" $U/reviews/$POST_ID/reply-text -d '{"text":"x"}'
code -X PUT "${S[@]}" $U/reviews/$R1/reply-text -d '{"text":"   "}'
$PSQL -Atc "select p.state, r.status, replace(r.\"originalText\", E'\\n', '\\n'), replace(r.\"approvedText\", E'\\n', '\\n') from \"PostReview\" r join \"Post\" p on p.id=r.\"postId\" where r.\"postId\"='$R1'"

echo; echo "## 9 the API key has no dismiss route; the session dismisses R2"
code -X POST "${K[@]}" $U/public/v1/reviews/$R2/dismiss
code -X POST "${S[@]}" $U/reviews/$R2/dismiss
echo "dismissed again:"; code -X POST "${S[@]}" $U/reviews/$R2/dismiss

echo; echo "## 10 a dismissed card can't be re-planned or removed by the API; GET still returns it, status dismissed"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply bob 5100 '"again"' '"again"' | sed "s/^{/{\"postId\":\"$R2\",/")]}"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"remove\":[\"$R2\"]}"
board

echo; echo "## 11 dismissed cards don't count: four new ones fill the day to 5 (R1, edited, + 4), a sixth is refused"
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply h1 6000 '"a"' '"w"'),$(reply h2 6000 '"b"' '"w"'),$(reply h3 6000 '"c"' '"w"'),$(reply h4 6000 '"d"' '"w"')]}" | head -1
code -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d "{\"date\":\"$D\",\"replies\":[$(reply h5 6000 '"e"' '"w"')]}"

echo; echo "## 12 the rows: every reply is a DRAFT post with a PostReview card of kind reply"
$PSQL -Atc "select r.\"postId\", p.state, r.status, to_char((r.\"plannedSlot\" at time zone 'UTC') at time zone 'America/Toronto','YYYY-MM-DD HH24:MI') || ' ET', coalesce(r.card::json->>'kind','(post card)'), left(p.content,40) from \"PostReview\" r join \"Post\" p on p.id=r.\"postId\" where p.\"deletedAt\" is null order by r.\"createdAt\""
echo "removed R3: $($PSQL -Atc "select (\"deletedAt\" is not null) || ' deleted, cards ' || (select count(*) from \"PostReview\" where \"postId\"='$R3') from \"Post\" where id='$R3'")"
