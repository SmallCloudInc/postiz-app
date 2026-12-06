# SMA-96 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `down.sh`): Postgres, Redis, Temporal and the
release image's backend (`v2.26.0-smallcloud.34`; this PR changes only the
frontend) in `sma96-*` containers on the `--internal` network
`sma96-internal`, X hosts pinned to 127.0.0.1, fake X preloaded
(`fake-x.cjs`), placeholder secrets only. `sma96-edge` (`edge.cjs`) publishes
the backend on 127.0.0.1:3996 and answers `GET /media` with a 500 while
`/tmp/sma96-log/fail-media` exists, the way a broken backend would. This
branch's frontend runs through `next dev` on :4296. One local user
(`sma96@example.com`, `seed.sh`) signs in through the login form; it has 4
uploaded files and 5 generated ones, 3 of them videos, so those tiles carry
both "✦ Generated" and "▶ Video" (the QA screenshot 61 case).

## Browser run (`run.sh` → `browser-run.txt`; `before-browser-run.txt` is the same run on the base code)

agent-browser (Chromium). Badge height 18px is one line.

| | base code (`before-*`) | this branch |
|---|---|---|
| ▶ Video badge, 1440/1180/1024 px wide | 32px, two lines, spills past the tile | 18px, inside the tile |
| ▶ Video badge, 360 px phone | 32px, two lines | 18px |
| ▶ Video badge, grid forced to its smallest tile (132px) | 32px, spills | 18px, inside |
| `GET /media` answers 500 | "0 files · No media yet" + Upload | "Couldn’t load your media" + Try again |

- AC1: with `GET /media` failing, `/library` shows "Couldn’t load your
  media" with Try again (`4-load-failed.png`); "No media yet" is nowhere on
  the page and the summary drops the file count. Try again while still
  failing sends a new request (edge log 1 → 2) and keeps the error. Try again
  after the backend recovers shows all 9 files (`5-retry-recovered.png`).
- AC1, cached data: a filter change that fails (Video, while the All page is
  cached) shows the error, not the stale grid (`6-filter-failed.png`); Try
  again then lists the 4 videos.
- Unchanged: a search with no match still says "Nothing matches"; a library
  that is really empty still says "No media yet" (`7-real-empty.png`).
- AC2: the ▶ Video badge stays 18px and inside its tile at 1440, 1180, 1024,
  820, 390 and 360 px and at a forced 132px tile (`1-`, `2-`, `3-`,
  `3b-badge-*.png`). Where both badges don't fit, "✦ Generated" truncates
  ("✦ Gener…"; its tooltip still says "Made or added by an agent").

## Guard proof (`guard-proof.sh` → `guard-proof.txt`, `x-calls.jsonl`)

From inside `sma96-backend` and `sma96-edge`, HTTPS to api.x.com,
api.twitter.com, upload.twitter.com, x.com and twitter.com fails
(ECONNREFUSED, pinned to 127.0.0.1); `sma96-backend` can't resolve any
outside host (example.com: EAI_AGAIN). The backend process's own fetch to
`POST https://api.x.com/2/tweets` is answered by the fake; any other X call
is refused. `x-calls.jsonl` is the fake X's request log: only the guard
check's two calls, nothing from the page. Nothing was published, scheduled
or created anywhere.

## Other checks

- `tsc --noEmit`, frontend: no errors.
- No backend, schema or dependency change. The desk media picker shares the
  loader; it is untouched here (out of scope) and still shows its empty state
  on a failed load.
