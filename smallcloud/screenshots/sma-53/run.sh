#!/usr/bin/env bash
# Exercises SMA-53 against the throwaway backend from setup.sh (:3953,
# FRONTEND_URL=http://localhost:4253). Needs API_KEY, ORG and DB. Every slot is
# in America/Toronto (ET) on Tue 2026-12-08, except one 8 PM ET slot, which is
# 01:00 UTC on Dec 9 and still on the Dec 8 board.
U=http://localhost:3953
K=(-H "Authorization: $API_KEY" -H "Content-Type: application/json")
sql() { psql "$DB" -Atc "$1"; }
plan() { curl -s -w "\nHTTP %{http_code}\n" "${K[@]}" $U/public/v1/reviews/plan-day -d "$1"; }
review() { curl -s "${K[@]}" "$U/public/v1/reviews?$1" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(JSON.stringify({date:j.date,timezone:j.timezone,boardUrl:j.boardUrl,cards:j.posts.length}));for(const p of j.posts)console.log(' ',JSON.stringify({postId:p.postId,plannedSlot:p.plannedSlot,format:p.format,notes:p.notes,source:p.source,settings:p.settings}))})"; }

sql "delete from \"PostReview\" where \"organizationId\"='$ORG'; delete from \"Post\" where \"organizationId\"='$ORG'" >/dev/null

echo "## 1 plan Tue Dec 8 ET: a build log 9:30 with notes, source and provider settings (one key X doesn't know), a how-to 13:00, a wins list 20:00 ET (01:00 UTC Dec 9), a post with no card fields 15:00"
plan '{"timezone":"America/Toronto","posts":[
 {"integrationId":"sma53-x","slot":"2026-12-08T09:30","variants":{"A":"Build log: shipped the board URL."},"format":"build_log","notes":"Lead with the screenshot.","source":"SmallCloudInc/postiz-app PR for SMA-53","settings":{"who_can_reply_post":"following","sma53_unknown":"kept"}},
 {"integrationId":"sma53-x","slot":"2026-12-08T13:00","variants":{"A":"How to plan a day of posts."},"format":"how_to"},
 {"integrationId":"sma53-x","slot":"2026-12-08T20:00","variants":{"A":"Wins this week."},"format":"wins_list","source":"weekly notes"},
 {"integrationId":"sma53-x","slot":"2026-12-08T15:00","variants":{"A":"No card fields."}}]}'
A=$(sql "select \"postId\" from \"PostReview\" where \"plannedSlot\"='2026-12-08 14:30'")
echo "A=$A"
echo "stored card and settings of A: $(sql "select r.card, p.settings from \"PostReview\" r join \"Post\" p on p.id=r.\"postId\" where r.\"postId\"='$A'")"

echo "## 2 get_review for Dec 8 ET: boardUrl on 2026-12-08, the 8 PM ET card (01:00 UTC Dec 9) is on it, card fields and settings echoed (__type left out)"
review "date=2026-12-08&timezone=America/Toronto"
echo "## 2b default timezone (America/New_York, same as ET): same day, same boardUrl"
review "date=2026-12-08"
echo "## 2c Dec 9 ET: no cards, boardUrl on 2026-12-09"
review "date=2026-12-09&timezone=America/Toronto"

echo "## 3 a format outside the set: refused with a 400, nothing written"
plan '{"timezone":"America/Toronto","posts":[{"integrationId":"sma53-x","slot":"2026-12-08T17:00","variants":{"A":"bad format"},"format":"thread"}]}'

echo "## 4 re-plan A with postId: new notes, format and source left out, so they are cleared"
plan "{\"timezone\":\"America/Toronto\",\"posts\":[{\"postId\":\"$A\",\"integrationId\":\"sma53-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"Build log, take 2.\"},\"notes\":\"Only notes now.\"}]}"

echo "## 5 replace Dec 8 with A only: boardDate is the day replaced; the other planned cards are removed"
plan "{\"timezone\":\"America/Toronto\",\"replaceDay\":\"2026-12-08\",\"posts\":[{\"postId\":\"$A\",\"integrationId\":\"sma53-x\",\"slot\":\"2026-12-08T09:30\",\"variants\":{\"A\":\"Build log, take 3.\"},\"format\":\"build_log\"}]}"
review "date=2026-12-08&timezone=America/Toronto"

echo "## 6 replace Dec 9 in Europe/London with nothing: boardDate is 2026-12-09 (the date replaced), not the ET date of London's midnight (Dec 8)"
plan '{"timezone":"Europe/London","replaceDay":"2026-12-09","posts":[]}'
