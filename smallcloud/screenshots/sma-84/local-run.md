# SMA-84 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`), the backend and the real orchestrator worker, all
`sma84-*` containers, from the release image `v2.26.0-smallcloud.40`. The
backend files this branch changes are transpiled by `up.sh` and mounted over
the image's copies; there was no docker build. `STRIP_LINKS_FROM_X_POSTS=true`
as on forge, `GROWTH_DESK_INTEGRATION_ID=sma84-x` (a fake X channel, token
`fake:fake`). This branch's frontend ran through `next dev` on :4284. The run
was made before the rebase onto SMA-87, 88, 89 and 101.

## Nothing could reach X or the live Postiz

- `safety-check.txt` (1:05 PM ET, while the reply was waiting): the scheduled
  reply was queued in `sma84-postgres` on the channel `sma84-x`, the stack has
  its own database and Temporal, and the scripts only talk to
  `localhost:3984`, which is `sma84-edge`.
- `guard-proof.txt`: from inside the backend, the orchestrator and the relay,
  HTTPS to api.x.com, api.twitter.com, upload.twitter.com, x.com and
  twitter.com fails (pinned to 127.0.0.1); the backend and orchestrator are
  only on a docker `--internal` network.
- `x-calls.jsonl`: every X call, answered by `fake-x.cjs`.

## Browser run (`run.sh`, `scheduled.sh` → `browser-run.txt`)

agent-browser (Chromium, Playwright's engine), 1440×900, signed in through the
login form. Only /replies.

- **Nothing sends without his text and a confirm.** The box starts empty
  (`1-…`), `l` on an empty box asks for text. Ctrl+Enter opens the confirm
  (`2-…`); Cancel leaves no post, no card and no tweet.
- **A deleted thread gets a 422** (`4-…`), with and without the dry run.
  Nothing is left behind and the thread stays open.
- **A double click sends once.** A double click on Send reply made one tweet
  (`3-…`); two API sends at the same moment answered 201 and 409, one tweet.
- **A scheduled reply posts as a reply at its jittered time.** Due 1:13:55 PM
  for the 1 PM slot, the fake X got it at 1:14:15 with
  `reply.in_reply_to_tweet_id` (`10-…`). The slot stayed free for an original.
- **A sent reply is in `/range` with `kind: reply`**: all three, with their
  links; each started its stats wake.
- Later on a 9h old thread warns (`5-…`); Cancel reply puts the text back
  (`6-…`). Saving over the scheduled reply (editor, public settings route) is a
  400; reopening or dismissing it is a 409. `x` dismisses, with Undo (`7-…`).
  The `?` sheet (`8-…`) and a phone (`9-…`).

Design reference: `paper/` (Paper "Postiz desk": Replies).
ESLint can't load the repo config on `smallcloud` (as on SMA-82 and SMA-83), so
it wasn't run.
