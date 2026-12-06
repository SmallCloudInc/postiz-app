# SMA-82 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`), the backend and the real orchestrator worker, all
`sma82-*` containers, from the release image of this branch's base
(`v2.26.0-smallcloud.38`, 95897749). This branch's two backend files
(`compose.dto.ts`, `compose.service.ts`: `mode: 'at'`) are transpiled by
`up.sh` and mounted over the image's copies; there was no docker build.
`STRIP_LINKS_FROM_X_POSTS=true` as on forge, `GROWTH_DESK_INTEGRATION_ID=sma82-x`
(a fake X channel, token `fake:fake`, handle `viper_fx`). This branch's
frontend runs through `next dev` on :4282. One local user
(`sma82@example.com`) signs in through the login form; two pictures and one
research item for today are seeded.

Design reference: `paper/` (Paper "Postiz desk": Write — thread, quote,
image; schedule dialog, browse queue; next-slot arrow tooltip; image picker;
mobile).

## Browser run (`run.sh` → `browser-run.txt`)

agent-browser (Chromium), 1440×900, plus one 390×844 shot. Only /write and
what it touches.

- Thread (`1-…`): ⌘↵ in a box adds a post; Alt+Q opens the quote field. Rings
  read "92 characters left" (first post: 280 − 24 for the quote link) and
  "193 characters left". The link warning names `postiz.com/blog`; the preview
  shows the text after stripping. Autosave put the draft in the URL
  (`?draft=<id>`), status "Saved".
- AC, a draft survives a reload (`2-…`): both posts and the quote come back
  (the link was stripped by the save, as the warning said; the quote comes
  back as `x.com/i/status/<id>`).
- ⌥↑ / ⌥↓ reorder the focused post.
- Split button (`3-…`): the arrow's tooltip: "Next free slot · Sun, Dec 6,
  1 PM (America › Toronto) · A few minutes of jitter are added on top. · ⌘⌥↵".
- Schedule dialog with S (`4-…`): 37 slots for 7 days, Everyone / Following /
  Mentioned replies, Best time `aria-disabled` with "Needs Insights (best hour
  not computed yet)" (Postiz PM's call, SMA-89 enables it). "in 3 hourz" can't
  be read; "tomorrow at 9am" reads "Mon, Dec 7, 9 AM ET · exactly, no jitter"
  (`5-…`). Enter queues it: `publishDate` = `plannedSlot` = 14:00 UTC.
- AC, Add to queue (`6-…`): ⌘↵ outside the editor; toast "1 PM slot · posts
  ≈1:12"; stored slot 18:00 UTC, publish 18:12:xx.
- AC, Post now (`7-…`, `8-…`): ⌘⇧↵ opens the confirm; Enter publishes; the fake
  X answers `POST /2/tweets`, and the dialog shows
  `https://twitter.com/viper_fx/status/1996079000000000001` with View on X.
- `?research=<id>` (`9-…`): the item in the side panel, the text empty and only
  the quote link prefilled; the first save marks the item `used` with its
  `usedPostId`.
- `?media=<id>` (`10-…`): the file is attached to the first post; alt text is
  stored on the post's media. Alt+I opens the picker; ⌘↵ in it adds the
  picture and the post stays a draft (before the fix in 426f84c6 the same ⌘↵
  also queued the post).
- AC, the `?` sheet (`11-…`) lists every Write action: Save draft, Add to queue,
  next slot, Pick a slot, Publish now, Add a post, move up/down, add image,
  quote, focus mode, new draft.
- Focus mode ⌘. (`12-…`) hides the rail and the panel; the rail's Scheduled
  tab (`13-…`) lists both queued posts with their ET times; phone (`14-…`).

## Guard proof (`guard-proof.sh` → `guard-proof.txt`, `x-calls.jsonl`)

From inside `sma82-backend`, `sma82-orchestrator` and `sma82-edge`, HTTPS to
api.x.com, api.twitter.com, upload.twitter.com, x.com and twitter.com fails
(ECONNREFUSED, pinned to 127.0.0.1); the backend can't resolve an outside host
(example.com: EAI_AGAIN). The process's own `POST https://api.x.com/2/tweets`
is answered by the fake; other X calls are refused. `x-calls.jsonl` holds the
start-ups, the run's one Post now and the guard's two probes. Nothing was
published, scheduled or created on any network or on the live Postiz.

## Other checks

- vitest `libraries/nestjs-libraries/src/database/prisma/compose`: 54 tests
  pass (3 new for `mode: 'at'`).
- `tsc --noEmit`: frontend clean. Backend: 6 errors, all in files this
  branch doesn't touch (agent, autopost, emails, short-linking), none in
  compose.
- ESLint can't load the repo config on `smallcloud` (circular structure in the
  config loader), so it wasn't run.
- No schema change, no new dependency.
