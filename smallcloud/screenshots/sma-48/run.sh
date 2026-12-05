#!/usr/bin/env bash
# Exercises the SMA-48 edit route against a throwaway local backend on :3999
# (STRIP_LINKS_FROM_X_POSTS=true). Needs AUTH (session JWT), API_KEY,
# X_INT (an X integration id), LI_INT (a LinkedIn integration id) and PSQL
# (a command that runs SQL on the throwaway database).
U=http://localhost:3999
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
code() { curl -s -w " HTTP %{http_code}\n" "$@"; }
row() { $PSQL -Atc "select p.id, p.content, r.status, r.\"selectedVariant\", r.\"originalText\", coalesce(r.\"approvedText\", '<null>') from \"Post\" p join \"PostReview\" r on r.\"postId\" = p.id where p.id = '$1'"; }

echo "## 1 plan-day (API key): two X posts and one LinkedIn post on 2026-12-08 ET"
curl -s "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T09:30:00\",\"variants\":{\"A\":\"Most teams don't have a scheduling problem, they have a review problem.\",\"B\":\"We cut our daily post review from 40 minutes to 5.\",\"C\":\"Six posts a day, three hooks each, reviewed in one place.\"}},{\"integrationId\":\"$X_INT\",\"slot\":\"2026-12-08T13:00:00\",\"variants\":{\"A\":\"Drafts are cheap. Review is where the time goes.\"}},{\"integrationId\":\"$LI_INT\",\"slot\":\"2026-12-08T17:00:00\",\"variants\":{\"A\":\"Our review board is live.\"}}]}" > plan.json
node -e "const j=require('./plan.json');console.log(JSON.stringify(j.posts.map(p=>({postId:p.postId,status:p.status,sel:p.selectedVariant}))))"
P1=$(node -p "require('./plan.json').posts[0].postId")
P2=$(node -p "require('./plan.json').posts[1].postId")
P3=$(node -p "require('./plan.json').posts[2].postId")
COUNT=$($PSQL -Atc 'select count(*) from "Post" where "deletedAt" is null')
echo "posts in DB: $COUNT"

echo "## 2 flip P1 to hook B (SMA-46 route), so the original text is hook B"
code -X PUT "${S[@]}" $U/reviews/$P1/variant -d '{"variant":"B"}'
row $P1

echo "## 3 edit P1 inline (session)"
code -X PUT "${S[@]}" $U/reviews/$P1/text -d '{"content":"We cut our daily post review from 40 minutes to 5. Here is the board we use."}'
echo "## 4 P1 after the edit: same id, new content, original kept, approved set, status edited"
row $P1
echo "posts in DB: $($PSQL -Atc 'select count(*) from "Post" where "deletedAt" is null') (was $COUNT)"

echo "## 5 edit P1 again with a scheme'd link: refused, names the link"
code -X PUT "${S[@]}" $U/reviews/$P1/text -d '{"content":"Read how at https://example.com/review-board"}'
echo "## 6 a bare domain is a link on X too"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"Try it on postiz.com today"}'
echo "## 7 P1 and P2 unchanged by 5 and 6"
row $P1
row $P2

echo "## 8 edit P1 a second time (edited stays editable), original still kept"
code -X PUT "${S[@]}" $U/reviews/$P1/text -d '{"content":"We cut our daily review from 40 minutes to 5 minutes."}'
row $P1

echo "## 9 an edited post can't flip its hook any more"
code -X PUT "${S[@]}" $U/reviews/$P1/variant -d '{"variant":"C"}'

echo "## 10 LinkedIn doesn't strip links, so a link saves there"
code -X PUT "${S[@]}" $U/reviews/$P3/text -d '{"content":"Our review board is live: https://example.com/board"}'

echo "## 11 empty / whitespace-only text"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"   "}'
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{}'

echo "## 12 unknown post"
code -X PUT "${S[@]}" $U/reviews/nope/text -d '{"content":"x"}'

echo "## 13 approved review is locked (status set to approved in the DB for this check)"
$PSQL -qc "update \"PostReview\" set status='approved' where \"postId\"='$P2'"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"changed"}'
$PSQL -qc "update \"PostReview\" set status='planned' where \"postId\"='$P2'"

echo "## 14 queued post is locked (state set to QUEUE in the DB for this check)"
$PSQL -qc "update \"Post\" set state='QUEUE' where id='$P2'"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"changed"}'
$PSQL -qc "update \"Post\" set state='DRAFT' where id='$P2'"

echo "## 15 a post with a thread reply is locked (open it in the post editor)"
$PSQL -qc "insert into \"Post\" (id, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"parentPostId\", state, \"updatedAt\") select 'sma48-reply', \"publishDate\", \"organizationId\", \"integrationId\", 'reply', \"group\", id, 'DRAFT', now() from \"Post\" where id='$P2'"
code -X PUT "${S[@]}" $U/reviews/$P2/text -d '{"content":"changed"}'
$PSQL -qc "delete from \"Post\" where id='sma48-reply'"
echo "P2 after 11-15:"; row $P2

echo "## 16 no session / API key only: 401, and no public edit route"
code -X PUT -H "Content-Type: application/json" $U/reviews/$P2/text -d '{"content":"x"}'
code -X PUT -H "auth: " "${K[@]}" $U/reviews/$P2/text -d '{"content":"x"}'
code -X PUT "${K[@]}" $U/public/v1/reviews/$P2/text -d '{"content":"x"}'

echo "## 17 get-review (API key, the get_review route) returns original and approved text"
curl -s "${K[@]}" "$U/public/v1/reviews?date=2026-12-08&timezone=America/Toronto" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);for(const p of j.posts)console.log(JSON.stringify({postId:p.postId,status:p.status,state:p.state,originalText:p.originalText,approvedText:p.approvedText}))})"

echo "## 18 nothing was scheduled"
$PSQL -Atc "select state, count(*) from \"Post\" where \"deletedAt\" is null group by state"
