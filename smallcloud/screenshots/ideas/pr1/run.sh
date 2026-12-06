#!/usr/bin/env bash
# PR 1 (SMA-105) on the throwaway stack: the Ideas routes as the desk calls
# them (a signed-in session) and as Social does (the API key), then what a
# rollback does to the new tables. Writes local-api-run.txt.
cd "$(dirname "$0")"; . ../env.sh
exec > local-api-run.txt 2>&1
AUTH=$(cat $IDEAS_LOG/auth); KEY=$(cat $IDEAS_LOG/key)
call() { curl -s -w ' -> %{http_code}\n' -X "$2" -H "$1" -H 'Content-Type: application/json' "$IDEAS_URL$3" ${4:+-d "$4"}; }
ses() { call "auth: $AUTH" "$@"; }
api() { call "Authorization: $KEY" "$@"; }
js() { sed 's/ -> [0-9]*$//' | python3 -c "import json,sys;d=json.load(sys.stdin);print($1)"; }
board() { ses GET /ideas | js "' | '.join(s+': '+', '.join(i['title'] for i in d['ideas'] if i['status']==s) for s in ['unassigned','todo','in_progress','done'])"; }
echo "# Ideas API run $(date -u +%FT%TZ)"
echo "## Board: create (first line is the title), move, order, delete, undo"
A=$(ses POST /ideas '{"text":"One\nbody line 1\n\nbody line 2","status":"todo"}' | js "d['id']")
B=$(ses POST /ideas '{"text":"Two","status":"todo"}' | js "d['id']"); C=$(ses POST /ideas '{"text":"Three"}' | js "d['id']")
ses GET /ideas/$A | js "(d['title'],d['body'])"; board
ses PUT /ideas/$C/move '{"status":"todo","beforeId":"'$A'"}'; board
ses PUT /ideas/$B/move '{"status":"done"}'; board
ses DELETE /ideas/$B; board; ses POST /ideas/$B/restore >/dev/null; board
echo "empty text: $(ses POST /ideas '{"text":"  "}')"; echo "bad column: $(ses PUT /ideas/$A/move '{"status":"later"}')"
echo "a null field: $(ses PATCH /ideas/$A '{"title":null}')"; echo "above an idea that left the column: $(ses PUT /ideas/$A/move '{"status":"todo","beforeId":"gone"}')"
ses PATCH /ideas/$A '{"labels":["Agents","Agents","Crew"],"title":"One, edited"}' | js "(d['title'],d['labels'],d['body'])"
echo "## Notes: his own, a run, a second run with guidance"
ses POST /ideas/$A/notes '{"text":"my note"}' | js "(d['author'],d['text'])"
R=$(ses POST /ideas/$A/notes-request '{}' | js "d['notesRequest']['id']")
echo "a second press: $(ses POST /ideas/$A/notes-request '{}')"
api GET '/public/v1/ideas?open=notes' | js "[(i['title'],i['notesRequest']['status']) for i in d['ideas']]"
N='{"requestId":"'$R'","notes":[{"text":"53 PRs","kind":"Number","sourceLabel":"GitHub","asOf":"2026-12-06"},{"text":"a 401","sourceLabel":"SMA-101","sourceUrl":"https://linear.app/x"}]}'
echo "10 identical pushes at once:"; for i in $(seq 10); do api POST /public/v1/ideas/$A/notes "$N" | js "d['result']" & done | sort | uniq -c
R2=$(ses POST /ideas/$A/notes-request '{"guidance":"how the webhook broke"}' | js "d['notesRequest']['id']")
echo "the old run again: $(api POST /public/v1/ideas/$A/notes "$N")"
api POST /public/v1/ideas/$A/notes '{"requestId":"'$R2'","notes":[{"text":"token missing","sourceLabel":"SMA-101"}]}' | js "d['result']"
ses GET /ideas/$A | js "[(n['author'],n['guidance'],n['text'],n['included']) for n in d['notes']]"
NID=$(ses GET /ideas/$A | js "d['notes'][0]['id']"); ses PATCH /ideas/$A/notes/$NID '{"included":false}'; ses DELETE /ideas/$A/notes/$NID
R3=$(ses POST /ideas/$A/notes-request '{"guidance":"x"}' | js "d['notesRequest']['id']"); ses DELETE /ideas/$A/notes-request | js "d['notesRequest']['status']"
echo "after Cancel: $(api POST /public/v1/ideas/$A/notes '{"requestId":"'$R3'","notes":[{"text":"late","sourceLabel":"x"}]}')"
echo "13 notes, no source: $(api POST /public/v1/ideas/$A/notes "$(python3 -c "import json;print(json.dumps({'requestId':'$R3','notes':[{'text':'x'}]*13}))")" | cut -c1-200)"
echo "## Variations"
V=$(ses POST /ideas/$A/variations-request '{"template":"series","direction":"short"}' | js "d['variationsRequest']['id']")
echo "two of a series: $(api POST /public/v1/ideas/$A/variations '{"requestId":"'$V'","variations":[{"angle":"a","parts":["1"]},{"angle":"b","parts":["2","3"]}]}')"
api POST /public/v1/ideas/$A/variations '{"requestId":"'$V'","variations":[{"angle":"a","parts":["1"]},{"angle":"b","parts":["2"]},{"angle":"c","parts":["3"],"caution":"Check the numbers"}]}' | js "(d['result'],[(v['output'],v['position'],v['parts'],v['caution']) for v in d['variations']])"
echo "unknown template: $(ses POST /ideas/$A/variations-request '{"template":"poem"}' | cut -c1-120)"
echo "## The API key can't change an idea, and no session is a 401"
for r in "POST /public/v1/ideas" "PATCH /public/v1/ideas/$A" "DELETE /public/v1/ideas/$A" "POST /public/v1/ideas/$A/notes-request"; do echo "$r: $(api $r '{"text":"x"}' | grep -o ' -> .*')"; done
echo "the key on the session route: $(api GET /ideas | grep -o ' -> .*')"
echo "posts in the database: $($PG 'select count(*) from "Post";')"
echo "## Rollback: the release's own db push (no Ideas tables in its schema) with ideas stored"
docker run --rm --network ideas-internal -e DATABASE_URL=postgresql://ideas:ideas@ideas-postgres:5432/ideas -w /app $IDEAS_IMAGE pnpm run prisma-db-push 2>&1 | grep -v '^$' | tail -14; echo "exit ${PIPESTATUS[0]}; ideas still stored: $($PG 'select count(*) from "Idea";')"
