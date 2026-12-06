#!/usr/bin/env bash
# The day the screenshots show (Mon 2026-12-07 ET): one planned post and
# three reply suggestions, on the same throwaway stack as run.sh.
U=http://localhost:3968
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
D=2026-12-07
curl -s -X POST "${K[@]}" $U/public/v1/reviews/plan-day -d "{\"timezone\":\"America/Toronto\",\"posts\":[{\"integrationId\":\"sma68-x\",\"slot\":\"${D}T09:30:00\",\"variants\":{\"A\":\"Ship the boring version first.\",\"B\":\"Boring first, clever later.\"}}]}" >/dev/null
LONG=$(node -e "console.log(JSON.stringify('We rebuilt our deploy pipeline three times this year. The first version was a pile of bash. The second was a platform with a UI nobody opened. The third is the first one again, with tests.\n\nWhat I would tell anyone starting: write the boring script, run it a hundred times, and only then decide what deserves a product. Most of what we automated early was work we stopped doing a month later.\n\nThe parts that lasted were the ones we had done by hand enough times to be bored of them.'))")
curl -s -X POST "${K[@]}" $U/public/v1/reviews/plan-replies -d @- <<JSON | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).replies.map(r=>r.postId+' @'+r.authorHandle).join('\n')))"
{"date":"$D","replies":[
 {"integrationId":"sma68-x","text":"Same here: the boring version taught us more than the clever one ever did. Notes from our rewrite at https://smallcloud.ai/blog/boring","targetPostId":"1996068000000000001","targetUrl":"https://x.com/alicebuilds/status/1996068000000000001","targetText":$LONG,"authorHandle":"alicebuilds","authorFollowers":12400,"whyReply":"Big builder audience, exactly our deploy story, and the thread is 40 minutes old"},
 {"integrationId":"sma68-x","text":"What did you cut first, the dashboard or the config? We cut the dashboard and nobody noticed for a month.","targetPostId":"1996068000000000002","targetUrl":"https://x.com/bobships/status/1996068000000000002","targetText":"Hot take: most internal tools should start as a CLI and stay that way until someone begs for a UI.","authorHandle":"bobships","authorFollowers":5100,"whyReply":"Asks the question our build log answered last week"},
 {"integrationId":"sma68-x","text":"We tried a review board for every post and kept it. The trick was letting the agent draft and keeping the human on the edit.","targetPostId":"1996068000000000003","targetUrl":"https://x.com/carolcodes/status/1996068000000000003","targetText":"Anyone actually using AI to draft social posts without it sounding like AI? Curious what the workflow looks like.","authorHandle":"carolcodes","authorFollowers":88000,"whyReply":"Highest reach today and a direct ask about our workflow"}
]}
JSON
