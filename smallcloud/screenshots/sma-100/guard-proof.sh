#!/usr/bin/env bash
# Proof that nothing in the sma100 stack can post for real (output:
# guard-proof.txt): placeholder credentials only, no orchestrator (no
# workflow can run), the backend has no route out and pins the X hosts to
# 127.0.0.1, and a request to X from inside it fails.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
echo "## Containers in the stack"
docker ps --filter name=sma100- --format '{{.Names}}  {{.Image}}' | sort
echo; echo "## Credential-like env vars in sma100-backend (all set by up.sh)"
docker exec sma100-backend printenv | grep -E '^(X_|TWITTER|LINKEDIN|FACEBOOK|OPENAI|STRIPE|[A-Z_]*(KEY|SECRET|TOKEN|CLIENT_ID))' | sort
echo; echo "## Networks and pinned hosts"
for c in sma100-backend sma100-edge; do echo "$c: $(docker inspect $c --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}') extraHosts=$(docker inspect $c --format '{{.HostConfig.ExtraHosts}}')"; done
docker network inspect sma100-internal --format 'sma100-internal Internal={{.Internal}}'
echo; echo "## From inside sma100-backend"
docker exec sma100-backend node -e 'const hosts=["https://api.x.com/2/tweets","https://api.twitter.com/2/tweets","https://upload.twitter.com/1.1/media/upload.json","https://x.com/","https://twitter.com/","https://example.com/"];(async()=>{for(const h of hosts){try{const r=await fetch(h,{method:"POST",body:"{}",signal:AbortSignal.timeout(8000)});console.log("REACHED",h,r.status)}catch(e){console.log("blocked",h,"->",(e.cause&&(e.cause.code||e.cause.message))||e.message)}}})()'
echo; echo "## Channels in the sma100 database (fake tokens)"
$PG 'select id, "providerIdentifier", profile, token, "inBetweenSteps" from "Integration" where "deletedAt" is null order by id;'
echo; echo "## Posts in the sma100 database"
$PG 'select count(*) from "Post";'
