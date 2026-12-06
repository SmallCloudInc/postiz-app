#!/usr/bin/env bash
# Shows that nothing in the Ideas stack can reach X: a request to each X host
# from inside ideas-backend and ideas-edge fails, and the backend's own fetch
# hits the fake X. Writes guard-proof.txt.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
{
echo "# Ideas guard proof, $(date -u +%FT%TZ)"
for c in ideas-backend ideas-orchestrator ideas-edge; do
  echo "## $c: networks $(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' $c)"
  for n in ideas-internal ideas-edge; do echo "   $n internal=$(docker network inspect -f '{{.Internal}}' $n)"; done
  docker exec $c grep -E 'x\.com|twitter\.com' /etc/hosts | sed 's/^/   hosts: /'
  for h in api.x.com api.twitter.com upload.twitter.com x.com twitter.com; do
    printf '   https://%s/ -> ' $h
    docker exec $c node -e "const h=require('https');h.get('https://$h/',r=>{console.log('REACHED',r.statusCode);process.exit(1)}).on('error',e=>console.log('failed:',e.code||e.message)).setTimeout(8000,function(){console.log('failed: timeout');this.destroy()})"
  done
done
echo "## ideas-backend: an outside host (no route out of ideas-internal)"
printf '   https://example.com/ -> '
docker exec ideas-backend node -e "require('https').get('https://example.com/',r=>console.log('REACHED',r.statusCode)).on('error',e=>console.log('failed:',e.code||e.message)).setTimeout(8000,function(){console.log('failed: timeout');this.destroy()})"
echo "## ideas-backend: the process's own fetch (fake-x preload)"
printf '   POST https://api.x.com/2/tweets -> '
docker exec ideas-backend node --require /ideas/fake-x.cjs -e "fetch('https://api.x.com/2/tweets',{method:'POST',body:JSON.stringify({text:'ideas guard check, never sent'})}).then(r=>r.json()).then(j=>console.log('fake answered',JSON.stringify(j)))"
printf '   GET https://upload.twitter.com/1.1/media/upload.json -> '
docker exec ideas-backend node --require /ideas/fake-x.cjs -e "fetch('https://upload.twitter.com/1.1/media/upload.json').then(()=>console.log('REACHED')).catch(e=>console.log('refused:',e.message))"
} 2>&1 | tee "${1:-$D}/guard-proof.txt"
