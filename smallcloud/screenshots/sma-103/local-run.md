# SMA-103 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`), SMA-84's with its
own names and ports: Postgres, Redis, Temporal, the backend and the real
orchestrator, all `sma103-*` containers, from the release image
`v2.26.0-smallcloud.45` (this branch's base, bb58be9c). The three backend files
this branch changes are mounted over the image's copies. This branch's frontend
ran through `next dev` on :4213. The only channel is `sma103-x`, token
`fake:fake`.

## Nothing could reach X or the live Postiz

- `guard-proof.txt`: from inside the backend, the orchestrator and the relay,
  HTTPS to api.x.com, api.twitter.com, upload.twitter.com, x.com and
  twitter.com fails (pinned to 127.0.0.1). The backend and orchestrator are
  only on a docker `--internal` network, with their own database and Temporal.
- X keys and the channel's token are placeholders.
- `x-calls.jsonl`: every X call, answered by `fake-x.cjs`.

## Browser run (`run.sh` → `browser-run.txt`)

agent-browser (Chromium), 1440×900, light mode, signed in through the login form.

1. `1-card.png`: Reply (R) between Quote it and Dismiss; the blog idea has none.
2. `2-composer.png`: the composer opened with `r`.
3. `3-confirm-later.png`: Later asks first.
4. `4-card-used.png`: scheduled, the card is under Used.
5. `5-replies-scheduled.png`: the scheduled reply on Replies.
6. `6-used-sent-and-scheduled.png`: one sent, one scheduled.

After the run, the toast's View link was changed to use the idea's own day
instead of the day on screen (type checked, not run again).
