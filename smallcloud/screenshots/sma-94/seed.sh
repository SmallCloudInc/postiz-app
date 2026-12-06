#!/usr/bin/env bash
# Fixtures for the throwaway stack (env.sh), after registering one user
# (cookie jar in /tmp/sma94-cookies.txt): gradient images and a short MP4,
# made locally. Files uploaded through the session route keep their original
# name, as the Postiz UI does; files sent through the public API have none,
# which is how postiz-drafts and the AI generator add them, so the desk
# shows those as Generated.
set -euo pipefail
B=http://localhost:3994
COOKIE=$(awk '$6 == "auth" {print $7}' /tmp/sma94-cookies.txt)
D=/tmp/sma94-fixtures
mkdir -p "$D"
P="docker exec sma94-postgres psql -U sma94 -d sma94 -At -c"
KEY=$($P 'select "apiKey" from "Organization" limit 1;')
mk() { magick -size 900x1600 "gradient:$2-$3" -rotate 90 "$D/$1"; }
mk board.png '#DCE3FB' '#F4F5F9'
mk desk-notes.jpg '#F3EEE4' '#E2D7C3'
mk review-card.png '#FCE9E7' '#F2B8B0'
mk logo-mark.png '#EDEDEF' '#CFCFD4'
mk office.jpg '#F3EEE4' '#D9CBB0'
mk inbox.png '#E6EBFB' '#F7F8FC'
ffmpeg -loglevel error -y -f lavfi -i "color=c=0xC9E3D5:s=640x360:d=3" -pix_fmt yuv420p "$D/team-call.mp4"
for f in board.png desk-notes.jpg team-call.mp4 review-card.png logo-mark.png office.jpg inbox.png; do
  curl -sf -o /dev/null -H "auth: $COOKIE" -F "file=@$D/$f" "$B/media/upload-simple"
done
mk g1.png '#1E2A55' '#3B55C9'
mk g2.png '#18181B' '#3F3F46'
mk g3.png '#E4DDFB' '#C9BDF3'
mk g4.png '#3B55C9' '#1E2A55'
for f in g1.png g2.png g3.png g4.png; do
  curl -sf -o /dev/null -H "Authorization: $KEY" -F "file=@$D/$f" "$B/public/v1/upload"
done
$P 'select "originalName", name from "Media" where "deletedAt" is null order by "createdAt";'
