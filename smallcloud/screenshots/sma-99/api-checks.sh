#!/usr/bin/env bash
# GET /media search and filter checks with the session cookie from seed.sh.
# Writes api-checks.txt. Stored names are random per seed, so the search
# terms are read from the database.
cd "$(dirname "$0")"; . ./env.sh
C=$(awk '$6 == "auth" {print $7}' /tmp/sma99-cookies.txt)
GEN=$($PG "select left(name,6) from \"Media\" where \"originalName\" is null and path like '%.mp4';")
TEAM=$($PG "select left(name,6) from \"Media\" where \"originalName\"='team-call.mp4';")
q() { printf '%-45s -> ' "GET /media?$1"; curl -s -H "auth: $C" "$SMA99_URL/media?$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log("total",j.total,"|",j.results.map(r=>r.originalName||r.name).join(", "))})'; }
{
echo "# SMA-99 API checks, $(date -u +%FT%TZ) (session cookie, sma99 stack)"
echo "# $GEN = start of the generated video's stored name (no original name)"
echo "# $TEAM = start of team-call.mp4's stored name (not shown, so not matched)"
q "page=1"; q "page=1&search=board"; q "page=1&search=$GEN"; q "page=1&search=$TEAM"
q "page=1&search=MP4"; q "page=1&search=png&source=generated"; q "page=1&search=$GEN&kind=image"
q "page=1&kind=video&source=generated"; q "page=1&kind=video&source=uploaded"; q "page=1&search=zzz"
} | tee api-checks.txt
