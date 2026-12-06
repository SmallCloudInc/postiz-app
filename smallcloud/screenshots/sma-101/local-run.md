# SMA-101 local run (2026-12-06, forge)

`up.sh`, `guard-proof.sh`, `run.sh`, then `down.sh`. Release image `.41` (without
this branch) with this branch's backend files (`patches.txt`) mounted over
it; no docker build. Placeholder secrets, a mock receiver that answers 401
without the bearer token, and posts seeded as already published rows. Nothing
was published or scheduled, and no real webhook or live Postiz was called.

- `guard-proof.txt`: no container reaches an X host; the backend has no way out.
- `x-calls.jsonl`: start-ups and the guard's two probes only.
- `run.txt`: a stats run started on the old worker gets six 401s, sleeps, and
  is finished by this branch's worker: the missed 1h goes out once, then 24h.
  Then the manual route, and `ingest-stats` clearing the overdue state.
- Screenshots 1 to 4: the banner on `/review` and `/insights`, shown and
  cleared. `/insights light: false` in the log is only the classic `dark` body
  class; the desk always draws its light theme, as the screenshots show.
