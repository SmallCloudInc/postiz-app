#!/usr/bin/env bash
# Fixtures on the throwaway stack (env.sh): one local test user registered
# through the real register route, a fake X channel (token fake:fake), and
# three gradient images uploaded through the session route, so the media
# library has a file to preview.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
J=/tmp/sma97-cookies.txt
curl -s -o /dev/null -c $J -X POST $SMA97_URL/auth/register -H "Content-Type: application/json" \
  -d '{"email":"sma97@example.com","password":"sma97-local","company":"SMA97","provider":"LOCAL"}'
$PG 'update "User" set activated = true;' >/dev/null
ORG=$($PG 'select id from "Organization" limit 1;')
$PG "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
     values ('sma97-x', 'sma97-x-internal', '$ORG', 'Tharshan', 'x', 'social', 'fake:fake', 'viper_fx', now())
     on conflict do nothing;" >/dev/null
COOKIE=$(awk '$6 == "auth" {print $7}' $J)
F=/tmp/sma97-fixtures; mkdir -p $F
mk() { magick -size 900x1600 "gradient:$2-$3" -rotate 90 "$F/$1"; }
mk board.png '#DCE3FB' '#F4F5F9'; mk desk-notes.jpg '#F3EEE4' '#E2D7C3'; mk review-card.png '#FCE9E7' '#F2B8B0'
for f in board.png desk-notes.jpg review-card.png; do
  curl -sf -o /dev/null -H "auth: $COOKIE" -F "file=@$F/$f" "$SMA97_URL/media/upload-simple"
done
$PG 'select email from "User";'
$PG 'select id, "providerIdentifier", profile, token from "Integration";'
$PG 'select "originalName" from "Media" where "deletedAt" is null order by "createdAt";'
