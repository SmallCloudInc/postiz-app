# SMA-83 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`), the backend and the real orchestrator worker, all
`sma83-*` containers, from the release image `v2.26.0-smallcloud.38`
(95897749). This branch's three compose backend files are transpiled by
`up.sh` and mounted over the image's copies: `compose.service.ts` and
`compose.dto.ts` (SMA-82's `mode: 'at'`, merged after the image was built) and
`get.compose.slots.dto.ts` (this branch: `days` up to 28). There was no docker
build. `STRIP_LINKS_FROM_X_POSTS=true` as on forge,
`GROWTH_DESK_INTEGRATION_ID=sma83-x` (a fake X channel, token `fake:fake`,
handle `viper_fx`). This branch's frontend runs through `next dev` on :4283.
One local user (`sma83@example.com`) signs in through the login form;
`run.sh` seeds four queued posts and two drafts through `POST /compose`.

Design reference: `paper/` (Paper "Postiz desk": Queue — Up next; Queue —
Week grid).

## Browser run (`run.sh` → `browser-run.txt`)

agent-browser (Chromium, Playwright's engine), 1440×900, plus one 390×844
shot. Only /queue and what it touches (Write's `?slot=` and its Up next
strip). `browser-run.txt` logs the toast, the selected row and the stored
queue (state, card slot, jittered publish time in ET) after every action.
`same page: true` means a marker set on `window` survived the action: no
reload.

- Up next (`1-…`): today and the days to the last queued post, one row per
  slot; the next-up banner; real time with `slot h:mm`, first line, `Thread ·
  3` and `1 media` badges; free slots faint.
- AC, each action updates in place: `t` (`2-…`) puts Tuesday's post in the
  1 PM slot and moves the three before it back one slot each; `n` keeps it
  there ("Already there", it was the first free slot); `m` (`3-…`) moves it
  to Mon 10:30 AM; `u` (`4-…`) makes it a draft and selects the slot it left,
  Undo queues it back there. Dragging a rail draft onto Mon 8:30 AM queues it
  (`5-…`). Dragging the 4 PM post onto the 1 PM one reorders them ("Queue
  reordered").
- AC, a stale reorder shows a refresh prompt (`6-…`): another session moves
  a post to the top through the API, then a drag on the page sends the old
  order; the API's 422 shows "The queue changed since you loaded it, so
  nothing moved." with Refresh, and the stored queue shows no move from the
  drag. Refresh reloads it and the prompt goes.
- AC, empty free slots offer "Write for this slot" (`7-…`): ↵ on a selected
  free slot opens `/write?slot=…` with the note "Writing for the Mon, Dec 7,
  12:30 PM slot" (`8-…`); ⌘⌥↵ queues the new post in that slot (stored
  Mon 12:30, posts 12:3x).
- Write's side panel ends with the Up next strip (`9-…`).
- Week (`10-…`): "Week of December 6", SUN with the Today pill to SAT, the
  America/Toronto chip, dashed slots, posts as `8:42 · slot 8:30 AM` with a
  one-line preview, "6 of 37 slots filled". A rail draft dragged onto Wed
  8:30 AM is queued there; a post dragged from Mon 12:30 PM onto Wed 2:30 PM
  moves (`11-…`). The pager's next week (`12-…`).
- The `?` sheet (`13-…`) lists the queue's keys: J, K, T, N, M, U, ↵.
- Phone (`14-…`).

## Guard proof (`guard-proof.sh` → `guard-proof.txt`, `x-calls.jsonl`)

From inside `sma83-backend`, `sma83-orchestrator` and `sma83-edge`, HTTPS to
api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com fails
(pinned to 127.0.0.1); the backend can't resolve an outside host. The
process's own `POST https://api.x.com/2/tweets` is answered by the fake; other
X calls are refused. `x-calls.jsonl` holds the start-ups and the guard's two
probes only: nothing in the run published (all posts were queued hours or
days ahead; the stack was removed before any came due). Nothing was
published, scheduled or created on any network or on the live Postiz.

## Other checks

- `tsc --noEmit` (frontend): clean.
- ESLint can't load the repo config on `smallcloud` (a config-validator crash
  in the loader, as on SMA-82), so it wasn't run.
- No schema change, no new dependency, no workflow or activity change.
