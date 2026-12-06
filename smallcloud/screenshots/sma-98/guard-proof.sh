#!/usr/bin/env bash
# Proof that nothing in the sma98 stack can post for real (output:
# guard-proof.txt): placeholder credentials only, the app containers have no
# route out and pin the X hosts to 127.0.0.1, and a request to X from inside
# them fails (raw network) or is answered by the fake (with the preload).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
echo "## Credential-like env vars in each app container (all set by up.sh)"
for c in sma98-backend sma98-frontend sma98-frontend-dev; do
  echo "-- $c"; docker exec $c printenv | grep -E '^(X_|TWITTER|LINKEDIN|FACEBOOK|OPENAI|STRIPE|[A-Z_]*(KEY|SECRET|TOKEN|CLIENT_ID))' | sort
done
echo; echo "## Networks and pinned hosts"
for c in sma98-backend sma98-frontend sma98-frontend-dev sma98-edge; do echo "$c: $(docker inspect $c --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}') extraHosts=$(docker inspect $c --format '{{.HostConfig.ExtraHosts}}')"; done
docker network inspect sma98-internal --format 'sma98-internal Internal={{.Internal}}'
JS='const hosts=["https://api.x.com/2/tweets","https://api.twitter.com/2/tweets","https://upload.twitter.com/1.1/media/upload.json","https://x.com/","https://twitter.com/","https://example.com/"];(async()=>{for(const h of hosts){try{const r=await fetch(h,{method:"POST",body:"{}",signal:AbortSignal.timeout(8000)});console.log("REACHED",h,r.status)}catch(e){console.log("blocked",h,"->",(e.cause&&(e.cause.code||e.cause.message))||e.message)}}})()'
echo; echo "## From inside the containers, raw network (no fake-x preload)"
for c in sma98-backend sma98-frontend sma98-frontend-dev; do echo "-- $c"; docker exec -e NODE_OPTIONS= $c node -e "$JS"; done
echo; echo "## With the fake-x preload the apps run with: POST /2/tweets hits the fake, the rest is refused"
docker exec sma98-backend sh -c 'cp /sma98-log/x-calls.log /sma98-log/x-calls.run.log 2>/dev/null; : > /sma98-log/x-calls.log'
for c in sma98-backend sma98-frontend sma98-frontend-dev; do echo "-- $c"; docker exec $c node -e "$JS"; done
echo "-- fake X log of these probes:"; grep -v preload $SMA98_LOG/x-calls.log
docker exec sma98-backend sh -c 'cat /sma98-log/x-calls.run.log >> /sma98-log/x-calls.log 2>/dev/null'
echo; echo "## Channels in the sma98 database"
docker exec sma98-postgres psql -U sma98 -d sma98 -c 'select id, "providerIdentifier", profile, token from "Integration" where "deletedAt" is null order by id;'
