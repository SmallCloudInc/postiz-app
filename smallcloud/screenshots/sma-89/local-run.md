# SMA-89 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`) and the backend, all `sma89-*` containers, from the
release image `v2.26.0-smallcloud.40` (2c684917, this branch's base) with this
branch's backend files transpiled and mounted over it. No docker build, and no
orchestrator, so nothing could publish. This branch's frontend ran through
`next dev` on :4289.

`seed-posts.mjs` writes 87 already published posts and replies on the desk's
channel and one on another channel to the throwaway database, then sends made
up stats through the real `ingest-stats` and verified figures through the real
Weekly route.

- `browser-run.txt` (`run.sh`, agent-browser, Chromium): the page with nothing
  published (`1-`), published without stats (`2-`), with stats (`3-`, `4-`),
  sorted (`5-`), Replies (`6-`), the range picker (`7-`), the CSV
  (`insights.csv`), a range that is too long, and a phone (`8-`).
- Numbers match `/range` (`compare.mjs`, end of `browser-run.txt`): an
  independent sum of `/public/v1/reviews/range` equals `/insights` for 7, 30
  and 60 days, for all, originals and replies.
- Zero X calls: the fake X's log has none after the whole browser run.
- `guard-proof.txt`: every X host fails from inside both containers, and the
  backend has no route out. `x-calls.jsonl` holds the process start-ups and the
  guard's own two probes, sent after the run.
