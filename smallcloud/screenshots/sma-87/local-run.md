# SMA-87 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal, the backend and the orchestrator, all `sma87-*` containers, from the
release image `v2.26.0-smallcloud.40` (2c684917, this branch's base). The
branch changes no backend file, so there was no docker build and no patch.
The frontend ran through `next dev` on :4287. One local user signs in through
the login form; the ideas are made up and pushed through
`POST /public/v1/research`. Design reference: `paper/`.

- `browser-run.txt`: the whole run (`run.sh`, agent-browser, Chromium).
  `list_research` lines are `GET /public/v1/research` with the API key, the
  route the tool reads.
- `guard-proof.txt`: from inside the backend, orchestrator and edge
  containers every X host is refused.
- `x-calls.jsonl`: the fake X's log. The only calls are the guard's two probes
  and one test post published to the fake, to check a used idea's link.
  Nothing was posted on X, and nothing was written on the live Postiz.
- `tsc --noEmit` (frontend): clean. ESLint wasn't run.
