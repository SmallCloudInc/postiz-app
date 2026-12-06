# SMA-88 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`) and the backend, all `sma88-*` containers, from the
release image `v2.26.0-smallcloud.40`. This branch's four backend files are
transpiled by `up.sh` and mounted over the image's copies; there was no docker
build and no orchestrator. `GROWTH_DESK_INTEGRATION_ID=sma88-x` (a fake X
channel, token `fake:fake`). This branch's frontend ran through `next dev` on
:4288. One local user (`sma88@example.com`) signs in through the login form.
Every figure and post is invented (`payloads.py`): `live.json` has the keys
Social's real push of Dec 6 has, `full.json` every section in SMALLCLOUD.md.

Design reference: `paper/weekly-light.jpg` (Paper "Postiz desk", Weekly). Its
slot strip and "Plan next week" aren't in SMA-88's scope and aren't built. The
page is wider than the artboard (1120px) so the per-post table fits.

## Browser run (`run.sh` → `browser-run.txt`)

agent-browser (Chromium), 1440×900 and 390 wide. Only /weekly. The log prints
the stored rows (week, figures, as-of day, payload hash) after each write.

- Nothing yet (`1-…`).
- AC, only the box filled (`2-…`): progress shows with no review.
- AC, Social's payload with missing sections hidden (`3-…`).
- AC, box and push never overwrite each other: the push keeps the figures, a
  new entry keeps the payload hash, a second push keeps the new figures.
- Snapshots (`4-…`): four entries on four weeks; the bar shows the latest
  (203,000), not the sum. Another day of the same week starts empty; clearing
  both figures removes an entry. Bad entries are refused.
- Every section (`5-…`), the chart's tip (`6-…`). AC, the post made in the X
  app (no `url`) links to `x.com/i/status/<id>`.
- Wrong-shaped sections are hidden, a `javascript:` link is dropped, an empty
  payload says so. Phone (`7-…`). No page errors.
- The API read `get_weekly_review` calls returns `verifiedSnapshots`.

## Guard proof (`guard-proof.sh` → `guard-proof.txt`, `x-calls.jsonl`)

From inside `sma88-backend` and `sma88-edge`, HTTPS to api.x.com,
api.twitter.com, upload.twitter.com, x.com and twitter.com fails (pinned to
127.0.0.1); the backend can't resolve an outside host. `x-calls.jsonl` holds
start-ups and the guard's own probes only. No post was created anywhere. The
live Postiz was only read (`get_weekly_review`, for the payload's keys).

## Other checks

- `tsc --noEmit` (frontend): clean. Backend: no error in the changed files.
- No schema change, no new dependency, no workflow or activity change.
