#!/usr/bin/env bash
# Shows that nothing in the SMA-83 stack can reach X: a request to each X host
# from inside sma83-backend and sma83-edge fails, and the backend's own fetch
# hits the fake X (logged to x-calls.jsonl). Writes guard-proof.txt.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
{
echo "# SMA-83 guard proof, $(date -u +%FT%TZ)"
for c in sma83-backend sma83-orchestrator sma83-edge; do
  echo "## $c: networks $(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' $c)"
  for n in sma83-internal sma83-edge; do echo "   $n internal=$(docker network inspect -f '{{.Internal}}' $n)"; done
  docker exec $c grep -E 'x\.com|twitter\.com' /etc/hosts | sed 's/^/   hosts: /'
  for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do
    printf '   https://%s/ -> ' $h
    docker exec $c node -e "const h=require('https');h.get('https://$h/',r=>{console.log('REACHED',r.statusCode);process.exit(1)}).on('error',e=>console.log('failed:',e.code||e.message)).setTimeout(8000,function(){console.log('failed: timeout');this.destroy()})"
  done
done
echo "## sma83-backend: an outside host (no route out of sma83-internal)"
printf '   https://example.com/ -> '
docker exec sma83-backend node -e "require('https').get('https://example.com/',r=>console.log('REACHED',r.statusCode)).on('error',e=>console.log('failed:',e.code||e.message)).setTimeout(8000,function(){console.log('failed: timeout');this.destroy()})"
echo "## sma83-backend: the process's own fetch (fake-x preload)"
printf '   POST https://api.x.com/2/tweets -> '
docker exec sma83-backend node --require /sma83/fake-x.cjs -e "fetch('https://api.x.com/2/tweets',{method:'POST',body:JSON.stringify({text:'sma83 guard check, never sent'})}).then(r=>r.json()).then(j=>console.log('fake answered',JSON.stringify(j)))"
printf '   GET https://upload.twitter.com/1.1/media/upload.json -> '
docker exec sma83-backend node --require /sma83/fake-x.cjs -e "fetch('https://upload.twitter.com/1.1/media/upload.json').then(()=>console.log('REACHED')).catch(e=>console.log('refused:',e.message))"
} 2>&1 | tee "$D/guard-proof.txt"
cp $SMA83_LOG/x-calls.log "$D/x-calls.jsonl"
