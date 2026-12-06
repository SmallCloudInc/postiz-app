#!/usr/bin/env bash
# Seeds the qa stack: one throwaway user registered through the real register
# route, four fake X channels (no real token), media uploaded through the
# session route (named = "uploaded") and the public API (no name = "generated",
# as postiz-drafts adds them), drafts / queued / published posts, research
# items and a weekly review through the growth-desk API. Fixtures are made by
# ffmpeg in /tmp/qa-desk-log/fixtures.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
U=$QA_URL/api; F=/tmp/qa-desk-log/fixtures; J=/tmp/qa-desk-log/cookies.txt
curl -s -c $J -o /dev/null -w 'register %{http_code}\n' -X POST $U/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"qa-desk@example.com","password":"qa-desk-local-1","company":"QA Desk","provider":"LOCAL"}'
$QA_PG 'update "User" set activated = true;' >/dev/null
ORG=$($QA_PG 'select id from "Organization" limit 1;')
$QA_PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"refreshNeeded\", disabled, \"inBetweenSteps\", \"tokenExpiration\", \"updatedAt\") values
 ('qa-x-viper','qa-x-viper-internal','$ORG','QA Viper','x','social','fake:fake','viper_fx',true,false,false,now()+interval '1 year',now()),
 ('qa-x-hire','qa-x-hire-internal','$ORG','QA Hirecrew','x','social','fake:fake','hirecrew_app',false,false,false,now()+interval '1 year',now()),
 ('qa-x-old','qa-x-old-internal','$ORG','QA Old','x','social','fake:fake','old_account',false,true,false,now()+interval '1 year',now()),
 ('qa-li-half','qa-li-half-internal','$ORG','QA LinkedIn','linkedin-page','social','fake','qa-page',false,false,true,now()+interval '1 year',now())
 on conflict do nothing;" >/dev/null
KEY=$($QA_PG 'select "apiKey" from "Organization" limit 1;')
AUTH=$(grep -P '\tauth\t' $J | cut -f7)
cp /tmp/qa-desk-log/fixtures/build-log-dec.png /tmp/qa-desk-log/fixtures/board-shot.png 2>/dev/null
for f in board-shot.png build-log-dec.png desk-notes.jpg team-photo.jpg chart-weekly.png wins-list.webp team-call.mp4; do
  [ -f $F/$f ] || cp $F/launch-hero.png $F/$f
  curl -s -o /dev/null -w "upload $f %{http_code}\n" -H "auth: $AUTH" -F "file=@$F/$f" $U/media/upload-simple; sleep 1; done
for f in gen-a.png gen-b.png gen-c.png gen-clip.mp4; do
  curl -s -o /dev/null -w "public upload $f %{http_code}\n" -H "Authorization: $KEY" -F "file=@$F/$f" $U/public/v1/upload; sleep 1; done
post(){ # type date integration text
  curl -s -o /dev/null -w "post $1 %{http_code}\n" -X POST $U/public/v1/posts -H "Authorization: $KEY" -H 'Content-Type: application/json' -d "{\"type\":\"$1\",\"date\":\"$2\",\"shortLink\":false,\"tags\":[],\"posts\":[{\"integration\":{\"id\":\"$3\"},\"value\":[{\"content\":\"$4\",\"image\":[]}],\"settings\":{\"__type\":\"x\",\"who_can_reply_post\":\"everyone\"}}]}"; }
post draft 2026-12-08T13:30:00.000Z qa-x-viper "Draft: what I learned shipping a desk in a week"
post draft 2026-12-09T15:30:00.000Z qa-x-viper "Draft: 5 wins from this sprint"
post schedule 2026-12-14T13:37:00.000Z qa-x-hire "Queued: hiring crews is easier with a checklist"
post schedule 2026-12-15T17:41:00.000Z qa-x-hire "Queued: the build log, week 49"
post draft 2026-12-04T15:00:00.000Z qa-x-hire "Published: shipped the media library"
post draft 2026-12-05T18:00:00.000Z qa-x-hire "Published: how we test a release"
$QA_PG "update \"Post\" set state='PUBLISHED', \"releaseId\"='19960600000000'||substr(md5(id),1,4), \"releaseURL\"='https://twitter.com/hirecrew_app/status/1996060000', \"publishDate\"=\"publishDate\" where content like '%Published:%';" >/dev/null
TODAY=$(TZ=America/New_York date +%F); TOM=$(TZ=America/New_York date -d tomorrow +%F)
curl -s -w ' research %{http_code}\n' -X POST $U/public/v1/research -H "Authorization: $KEY" -H 'Content-Type: application/json' -d "[
 {\"kind\":\"post\",\"date\":\"$TOM\",\"topic\":\"Build logs that get replies\",\"sourceUrl\":\"https://x.com/someone/status/1990000000000000001\",\"sourcePostId\":\"1990000000000000001\",\"authorHandle\":\"someone\",\"whyFits\":\"Same audience, shows the work\",\"metrics\":{\"likes\":420,\"replies\":38},\"suggestedType\":\"build_log\"},
 {\"kind\":\"reply\",\"date\":\"$TOM\",\"threadUrl\":\"https://x.com/founder/status/1990000000000000002\",\"targetPostId\":\"1990000000000000002\",\"authorHandle\":\"founder\",\"whyFits\":\"Asks how small teams test releases\",\"pointer\":\"Share the throwaway stack angle\",\"replyCount\":12,\"ageMinutes\":40}]" | head -c 300; echo
MON=$(TZ=America/New_York date -d 'last monday' +%F)
curl -s -o /dev/null -w "weekly %{http_code}\n" -X PUT $U/public/v1/weekly-reviews/$MON -H "Authorization: $KEY" -H 'Content-Type: application/json' -d '{"payload":{"summary":"Week 49: 3 build logs, 1 winner"}}'
echo "ORG=$ORG"; echo "export QA_KEY_FILE=/tmp/qa-desk-log/key"; echo "$KEY" > /tmp/qa-desk-log/key
