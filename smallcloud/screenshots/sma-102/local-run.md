# SMA-102 local run (2026-12-06, forge)

`up.sh`, `seed.sh`, `guard-proof.sh`, this branch's frontend (`env.sh` has the
command), `run.sh`, then `down.sh`. Backend and orchestrator are this branch's
own builds, mounted read-only on the release image `.45`. Own Postgres, Redis
and Temporal, placeholder secrets, a fake X channel (token `fake:fake`). The
live Postiz was not touched.

- `guard-proof.txt`: from inside the backend, the orchestrator (it sends) and
  the relay, HTTPS to every X host fails; the backend and orchestrator are only
  on a docker `--internal` network with no route out.
- `x-calls.jsonl`: every send, all answered by `fake-x.cjs`. The undone posts and
  the post whose workflow was left running are not in it.
- `browser-run.txt`: the run, only Publish, Undo and the Queue status.

| Screenshot | |
|---|---|
| `1-after-publish-queued.png` | The editor right after Publish, toast Queued |
| `2-toast-sending.png`, `3-toast-posted.png`, `5-toast-failed.png` | The toast's other states |
| `4-undone.png` | After Undo: the post is open again as a draft |
| `6-queue-failed.png`, `7-queue-retry.png` | Queue: Failed, and Retry's confirm |
| `8-queue-queued.png`, `9-queue-sending.png`, `10-queue-posted.png` | One Queue row, no reload |

"Fourth post" in the Queue screenshots is the guard test: its row was set back
to a draft in the database with its workflow left running on purpose.
