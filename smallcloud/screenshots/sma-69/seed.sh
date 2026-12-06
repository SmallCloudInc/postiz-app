#!/usr/bin/env bash
# The day the screenshots show (tomorrow in ET) on the same throwaway stack as
# run.sh: four reply suggestions. erin's is sent at once (through the fake X)
# so a sent card shows; dave's answers the post alice's reply (run.sh) already
# went to, so its confirm step warns.
U=http://localhost:3969
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
D=$(TZ=America/Toronto date -d tomorrow +%F)
LONG=$(node -e "console.log(JSON.stringify('We rebuilt our deploy pipeline three times this year. The first version was a pile of bash. The second was a platform with a UI nobody opened. The third is the first one again, with tests.\n\nWhat I would tell anyone starting: write the boring script, run it a hundred times, and only then decide what deserves a product.'))")
curl -s -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d @- <<JSON | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).replies.map(r=>r.postId+' @'+r.authorHandle).join('\n')))" | tee /tmp/sma69-seed.txt
{"date":"$D","replies":[
 {"integrationId":"sma69-x","text":"Same here: the boring version taught us more than the clever one ever did. Notes from our rewrite at https://smallcloud.ai/blog/boring","targetPostId":"1996069200000000001","targetUrl":"https://x.com/alicebuilds/status/1996069200000000001","targetText":$LONG,"authorHandle":"alicebuilds","authorFollowers":12400,"whyReply":"Big builder audience, exactly our deploy story, and the thread is 40 minutes old"},
 {"integrationId":"sma69-x","text":"+1 to the boring script. Ours is still 80 lines of bash: https://github.com/smallcloud/boring","targetPostId":"1996069100000000001","targetUrl":"https://x.com/alicebuilds/status/1996069100000000001","targetText":"Hot take: the deploy script you are embarrassed by is the one that works.","authorHandle":"davedeploys","authorFollowers":3100,"whyReply":"Same thread as yesterday's reply, different angle"},
 {"integrationId":"sma69-x","text":"We tried a review board for every post and kept it. The trick was letting the agent draft and keeping the human on the edit.","targetPostId":"1996069200000000003","targetUrl":"https://x.com/erinwrites/status/1996069200000000003","targetText":"Anyone actually using AI to draft social posts without it sounding like AI? Curious what the workflow looks like.","authorHandle":"erinwrites","authorFollowers":88000,"whyReply":"Highest reach today and a direct ask about our workflow"}
]}
JSON
E=$(grep erinwrites /tmp/sma69-seed.txt | cut -d' ' -f1)
curl -s -X POST "${S[@]}" $U/reviews/$E/send -d '{}' >/dev/null
echo "board: http://localhost:4269/review?date=$D"
