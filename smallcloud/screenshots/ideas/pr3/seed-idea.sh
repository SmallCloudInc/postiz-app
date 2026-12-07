#!/usr/bin/env bash
# The build-story idea with notes and one image, through the real routes. Run
# after pr2/seed-ideas.sh.
cd "$(dirname "$0")"; . ../env.sh
H=(-s -H "auth: $(cat $IDEAS_LOG/auth)" -H 'Content-Type: application/json'); id() { python3 -c "import json,sys;print(json.load(sys.stdin)$1)"; }
I=$(curl "${H[@]}" -X POST $IDEAS_URL/ideas -d '{"status":"todo","text":"How my X growth desk gets built\nA fork of Postiz, designed in Paper, built by Grok Bot with Linear, T3 threads, PR review and deploys."}' | id "['id']")
M=$(curl -s -H "auth: $(cat $IDEAS_LOG/auth)" -F "file=@../../sma-84/1-open.png;type=image/png" $IDEAS_URL/media/upload-server | python3 -c 'import json,sys;m=json.load(sys.stdin);print(json.dumps({"labels":["Build story"],"media":[{"id":m["id"],"path":m["path"]}]}))')
curl "${H[@]}" -o /dev/null -w 'image %{http_code}\n' -X PATCH $IDEAS_URL/ideas/$I -d "$M"
for n in "53 pull requests merged since Dec 1, and 43 tagged releases." "One Linear issue, one T3 thread, one PR." "The stats webhook got a 401 on all 6 tries and nobody noticed."; do curl "${H[@]}" -o /dev/null -X POST $IDEAS_URL/ideas/$I/notes -d "{\"text\":\"$n\"}"; done
