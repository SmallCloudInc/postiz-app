#!/usr/bin/env bash
# One local test user (sma96@example.com, registered through POST
# /auth/register) and fixtures: uploaded images through the session route
# (they keep their original name), and generated images plus generated
# videos through the public API with the org API key (no original name, the
# way postiz-drafts and the AI generator add them). The generated videos are
# the tiles that carry both "✦ Generated" and "▶ Video" (QA screenshot 61).
set -euo pipefail
D0=$(cd "$(dirname "$0")" && pwd); . "$D0/env.sh"
B=$SMA96_URL; J=/tmp/sma96-cookies.txt; D=/tmp/sma96-fixtures
mkdir -p "$D"
curl -sf -c $J -o /dev/null -H 'Content-Type: application/json' -X POST $B/auth/register \
  -d '{"email":"sma96@example.com","password":"sma96-local-only","provider":"LOCAL","company":"SMA-96 test","datesToAvoid":[]}'
COOKIE=$(awk '$6 == "auth" {print $7}' $J)
KEY=$($PG 'select "apiKey" from "Organization" limit 1;')
mk() { magick -size 900x1600 "gradient:$2-$3" -rotate 90 "$D/$1"; }
vid() { ffmpeg -loglevel error -y -f lavfi -i "color=c=$2:s=640x360:d=2" -pix_fmt yuv420p "$D/$1"; }
mk board.png '#DCE3FB' '#F4F5F9'; mk desk-notes.jpg '#F3EEE4' '#E2D7C3'; mk office.jpg '#F3EEE4' '#D9CBB0'
vid team-call.mp4 0xC9E3D5
for f in board.png desk-notes.jpg office.jpg team-call.mp4; do
  curl -sf -o /dev/null -H "auth: $COOKIE" -F "file=@$D/$f" "$B/media/upload-simple"
done
mk g1.png '#1E2A55' '#3B55C9'; mk g2.png '#18181B' '#3F3F46'
vid gen-clip-1.mp4 0x3B55C9; vid gen-clip-2.mp4 0x18181B; vid gen-clip-3.mp4 0xE4DDFB
for f in g1.png gen-clip-1.mp4 g2.png gen-clip-2.mp4 gen-clip-3.mp4; do
  curl -sf -o /dev/null -H "Authorization: $KEY" -F "file=@$D/$f" "$B/public/v1/upload"
done
$PG 'select coalesce("originalName",'"'"'(generated)'"'"'), path from "Media" where "deletedAt" is null order by "createdAt";'
