#!/usr/bin/env bash
# Proof that nothing in the qa stack can post for real (output: guard-proof.txt).
echo "## Credential-like env vars in each app container (all set by up.sh)"
for c in qa-backend qa-orchestrator qa-frontend; do
  echo "-- $c"; docker exec $c printenv | grep -E '^(X_|TWITTER|LINKEDIN|FACEBOOK|INSTAGRAM|THREADS|BLUESKY|MASTODON|REDDIT|TIKTOK|YOUTUBE|DISCORD|SLACK|OPENAI|STRIPE|[A-Z_]*(KEY|SECRET|TOKEN|CLIENT_ID))' | sort
done
echo; echo "## Networks"; for c in qa-backend qa-orchestrator qa-frontend; do echo "$c: $(docker inspect $c --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}') extraHosts=$(docker inspect $c --format '{{.HostConfig.ExtraHosts}}')"; done
docker network inspect qa-internal --format 'qa-internal Internal={{.Internal}}'
JS='const hosts=["https://api.x.com/2/tweets","https://api.twitter.com/2/tweets","https://upload.twitter.com/1.1/media/upload.json","https://x.com/","https://twitter.com/","https://example.com/"];(async()=>{for(const h of hosts){try{const r=await fetch(h,{method:"POST",body:"{}",signal:AbortSignal.timeout(8000)});console.log("REACHED",h,r.status)}catch(e){console.log("blocked",h,"->",(e.cause&&(e.cause.code||e.cause.message))||e.message)}}})()'
echo; echo "## Raw network, no fake-x preload (NODE_OPTIONS empty)"
for c in qa-backend qa-orchestrator qa-frontend; do echo "-- $c"; docker exec -e NODE_OPTIONS= $c node -e "$JS"; done
echo; echo "## With the fake-x preload the apps run with (backend, orchestrator)"
for c in qa-backend qa-orchestrator; do echo "-- $c"; docker exec $c node -e "$JS"; done
echo; echo "## Channels in the qa database (not deleted)"
docker exec qa-postgres psql -U qa -d qa -c 'select id, "providerIdentifier", profile, token, disabled, "refreshNeeded" from "Integration" where "deletedAt" is null order by id;'
