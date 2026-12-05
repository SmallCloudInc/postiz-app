#!/usr/bin/env bash
# Exercises SMA-54's move-slot refusals (PUT /reviews/:postId/slot, the
# session route behind the board's slot move) against the same throwaway
# backend on :3954. Needs AUTH (session JWT) and M (a planned card on
# 2026-12-09 ET).
U=http://localhost:3954
S=(-H "auth: $AUTH" -H "Content-Type: application/json")
move() { echo "PUT {\"slot\":\"$1\"}"; curl -s -w " HTTP %{http_code}\n" -X PUT "${S[@]}" "$U/reviews/$M/slot" -d "{\"slot\":\"$1\",\"timezone\":\"America/Toronto\"}"; }

echo "## 5 move-slot: a slot that isn't a date is a 422"
move "tomorrow at 9"
echo "## 6 move-slot: a past slot is a 422 and shows the slot in ET and UTC"
move "2026-12-04T09:00:00"
move "2026-12-01T15:00:00Z"
echo "## 7 move-slot: another day is still the 400 it was (not slot validation)"
move "2026-12-10T10:00:00"
echo "## 8 move-slot: a slot later on the same day still moves (200)"
move "2026-12-09T14:15:00"
