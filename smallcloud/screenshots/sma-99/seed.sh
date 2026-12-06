#!/usr/bin/env bash
# One local test user (sma99@example.com, registered through POST
# /auth/register) and fixtures: uploads through the session route (they keep
# their original name) and generated files through the public API with the
# org API key (no original name, the way postiz-drafts and the AI generator
# add them; the library shows their stored hash name). Videos have known
# lengths: team-call.mp4 0:14, demo.mp4 1:05, a generated clip 0:03.
set -euo pipefail
D0=$(cd "$(dirname "$0")" && pwd); . "$D0/env.sh"
B=$SMA99_URL; J=/tmp/sma99-cookies.txt; D=/tmp/sma99-fixtures
mkdir -p "$D"
curl -sf -c $J -o /dev/null -H 'Content-Type: application/json' -X POST $B/auth/register \
  -d '{"email":"sma99@example.com","password":"sma99-local-only","provider":"LOCAL","company":"SMA-99 test","datesToAvoid":[]}'
COOKIE=$(awk '$6 == "auth" {print $7}' $J)
KEY=$($PG 'select "apiKey" from "Organization" limit 1;')
mk() { magick -size 900x1600 "gradient:$2-$3" -rotate 90 "$D/$1"; }
vid() { ffmpeg -loglevel error -y -f lavfi -i "color=c=$2:s=640x360:d=$3" -pix_fmt yuv420p -movflags +faststart "$D/$1"; }
mk board.png '#DCE3FB' '#F4F5F9'; mk desk-notes.jpg '#F3EEE4' '#E2D7C3'; mk launch-hero.png '#1E2A55' '#3B55C9'
vid team-call.mp4 0xC9E3D5 14; vid demo.mp4 0xE6F2EC 65
for f in board.png desk-notes.jpg team-call.mp4 launch-hero.png demo.mp4; do
  curl -sf -o /dev/null -H "auth: $COOKIE" -F "file=@$D/$f" "$B/media/upload-simple"
done
mk g1.png '#18181B' '#3F3F46'; mk g2.png '#E9E4FB' '#C9BDF2'; vid gen-clip.mp4 0x3B55C9 3
for f in g1.png gen-clip.mp4 g2.png; do
  curl -sf -o /dev/null -H "Authorization: $KEY" -F "file=@$D/$f" "$B/public/v1/upload"
done
$PG 'select coalesce("originalName",'"'"'(generated)'"'"'), name, path from "Media" where "deletedAt" is null order by "createdAt";'
