#!/usr/bin/env bash
# SMA-67 on a throwaway local stack: sma67-postgres, sma67-redis and
# sma67-temporal (temporal server start-dev, persisted to a volume), the real
# orchestrator worker from this branch's build, and receiver.js standing in
# for Social's routine. Posts are confirmed published through the real
# PostsService (driver.js). Nothing calls X: the channel has no real token.
cd "$(dirname "$0")"; . ./env.sh
P="docker exec sma67-postgres psql -U sma67 -d sma67 -At -c"
T="docker exec sma67-temporal temporal --address 127.0.0.1:7233"
LOG=/tmp/sma67-orchestrator.log; RLOG=/tmp/sma67-receiver.log; : > $LOG; : > $RLOG
et() { TZ=America/Toronto date '+%a %b %-d %-I:%M:%S %p ET'; }
drive() { node driver.js "$@" 2>&1 | grep -v "^\s*$"; }
start_worker() {
  (cd ../../../apps/orchestrator && exec node --experimental-require-module ./dist/apps/orchestrator/src/main.js >> $LOG 2>&1) & WORKER=$!
  until curl -s -o /dev/null localhost:3967; do sleep 1; done; echo "worker up (pid $WORKER) at $(et)"
}
stop_worker() { kill $WORKER; wait $WORKER 2>/dev/null; echo "worker stopped at $(et)"; }
runs() { $T workflow list --query 'WorkflowType="reviewStatsWorkflow"' -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const w of JSON.parse(s||'[]').sort((a,b)=>a.execution.workflowId.localeCompare(b.execution.workflowId)))console.log(w.execution.workflowId, w.status.replace('WORKFLOW_EXECUTION_STATUS_',''))})"; }
timers() { $T workflow show -w "$1" -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const e=JSON.parse(s).events;for(const x of e){if(x.timerStartedEventAttributes)console.log('  timer',x.timerStartedEventAttributes.timerId,'fires in',x.timerStartedEventAttributes.startToFireTimeout);if(x.activityTaskScheduledEventAttributes)console.log('  sendReviewStats',x.activityTaskScheduledEventAttributes.input.payloads.map(p=>Buffer.from(p.data,'base64').toString()).join(' '))}})"; }
received() { node -e "for(const l of require('fs').readFileSync('$RLOG','utf8').trim().split('\n').filter(Boolean)){const r=JSON.parse(l);if(!'$1'||r.body.postId==='$1')console.log(r.status,r.verifiedWith,r['webhook-id'],'window',r.body.window,'sentAt',r.body.sentAt,'late by',r.lateBy)}"; }

echo "## 0 fixtures, receiver (answers 500 to sma67-p4's 1h window), worker"
./setup.sh
FAIL=sma67-p4:1h node receiver.js >> $RLOG 2>&1 & RECEIVER=$!
start_worker

echo; echo "## 1 sma67-p3 was marked PUBLISHED 59 minutes ago with releaseId 'missing'; its id is connected now (updateReleaseId)"
# when p3 was marked PUBLISHED, read before the update moves updatedAt
DUE=$($P "select extract(epoch from \"updatedAt\")::int + 3600 from \"Post\" where id='sma67-p3';")
drive updateReleaseId sma67-org sma67-p3 1996067000000000003
sleep 3; timers review-stats_sma67-p3
echo "## 1b take the worker AND Temporal down across p3's 1h window, then bring them back"
stop_worker; docker stop sma67-temporal >/dev/null; echo "temporal stopped at $(et)"
echo "p3's 1h window is due at $(TZ=America/Toronto date -d @$DUE '+%-I:%M:%S %p ET'); waiting until 30s past it"
sleep $(( DUE + 30 - $(date +%s) ))
docker start sma67-temporal >/dev/null; until $T operator cluster health >/dev/null 2>&1; do sleep 1; done; echo "temporal up at $(et)"
start_worker; sleep 5
received sma67-p3; timers review-stats_sma67-p3

echo; echo "## 2 sma67-p1 publishes now (updatePost, what the post workflow calls): one run, timers for 1h, then 24h and 7d"
drive updatePost sma67-p1 1996067000000000001 https://twitter.com/sma67local/status/1996067000000000001
sleep 3; timers review-stats_sma67-p1
echo "## 2b p1 published again (a republish calls updatePost again): still the same single run"
drive updatePost sma67-p1 1996067000000000001 https://twitter.com/sma67local/status/1996067000000000001

echo; echo "## 3 no run: p5 no card, p6 a draft, p7 releaseId 'missing', p8 an X article draft (generic URL)"
drive updatePost sma67-p5 1996067000000000005 https://twitter.com/sma67local/status/1996067000000000005
drive updateResolvedRelease sma67-p6 sma67-org 1996067000000000006 https://twitter.com/sma67local/status/1996067000000000006
drive updatePost sma67-p7 missing ''
drive updatePost sma67-p8 1996067000000000008 https://x.com/i/articles
$P "select id, state, \"releaseId\" from \"Post\" where id in ('sma67-p5','sma67-p6','sma67-p7','sma67-p8') order by id;"

echo; echo "## 4 sma67-p2 released 8 days ago, id connected now: all three windows are overdue and go out at once, in order"
drive updateReleaseId sma67-org sma67-p2 1996067000000000002
sleep 8; received sma67-p2

echo; echo "## 5 sma67-p4 (8 days ago too): Social answers 500 to its 1h window. 6 attempts 2s,4s,8s,16s,32s apart, then abandoned; 24h and 7d still go out"
drive updateReleaseId sma67-org sma67-p4 1996067000000000004
sleep 75; received sma67-p4
grep "review-stats:sma67-p4" $LOG | sed 's/^.*\(Review stats\)/\1/' | cut -c1-200

echo; echo "## 6 p2's run completed; confirming its publish again does not start a second one"
drive updatePost sma67-p2 1996067000000000002 ''
runs

echo; echo "## 7 env unset: p9 publishes, no run, one log line"
( unset SOCIAL_STATS_WEBHOOK_URL SOCIAL_STATS_WEBHOOK_SECRET; drive updatePost sma67-p9 1996067000000000009 https://twitter.com/sma67local/status/1996067000000000009 )
$P "select id, state, \"releaseId\" from \"Post\" where id='sma67-p9';"

echo; echo "## 8 a raw (not whsec_) key is used as its own bytes: one direct sendReviewStats for p1's 1h window, verified with the raw key"
( export SOCIAL_STATS_WEBHOOK_SECRET=$TEST_KEY_RAW; drive sendReviewStats sma67-p1 1h 2026-12-05T22:00:00.000Z )
received sma67-p1

echo; echo "## 9 every request the receiver got, with one full example"
received
head -1 $RLOG | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.stringify(JSON.parse(s),null,1)))"
echo "worker log lines:"; grep "Review stats" $LOG | sed 's/^.*\(Review stats\)/\1/' | cut -c1-200 | sort | uniq -c
runs

stop_worker; kill $RECEIVER
