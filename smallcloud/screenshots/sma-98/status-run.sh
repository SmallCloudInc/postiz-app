#!/usr/bin/env bash
# HTTP status of /desk-kit (output: status-run.txt), from inside sma98-edge:
# sma98-frontend-before is the release image's own frontend (this branch's
# base, the bug); sma98-frontend is this branch's production build;
# sma98-frontend-dev is this branch under `next dev`. With no session and with
# the seeded user's session (cookie auth).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
AUTH=$(curl -s -D - -o /dev/null -X POST $SMA98_API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"sma98@example.com","password":"sma98-local-only-1","provider":"LOCAL"}' | grep -i '^auth:' | cut -d' ' -f2 | tr -d '\r')
docker exec -e AUTH="$AUTH" sma98-edge node -e '
(async () => {
  for (const [name, host] of [["before (release image)", "sma98-frontend-before"], ["after, production build", "sma98-frontend"], ["after, next dev", "sma98-frontend-dev"]]) {
    for (const path of ["/desk-kit", "/desk-kit/anything", "/write"]) {
      for (const [who, cookie] of [["signed out", ""], ["seeded user", "auth=" + process.env.AUTH]]) {
        const r = await fetch(`http://${host}:4200${path}`, { redirect: "manual", headers: { cookie } });
        const body = await r.text();
        const title = (body.match(/<title>([^<]*)<\/title>/) || [])[1];
        const where = r.status >= 300 && r.status < 400 ? ` (to ${r.headers.get("location")})` : ` (title "${title}")`;
        console.log(`${name.padEnd(24)} ${who.padEnd(11)} GET ${path.padEnd(19)} -> ${r.status}${where}`);
      }
    }
  }
})()'
