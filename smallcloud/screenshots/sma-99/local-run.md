# SMA-99 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `down.sh`): Postgres, Redis, Temporal and the
backend in `sma99-*` containers on the `--internal` network `sma99-internal`,
X hosts pinned to 127.0.0.1, fake X preloaded (`fake-x.cjs`), placeholder
secrets only. The backend is the branch base's release image
(`v2.26.0-smallcloud.37`, revision c7a9a537), with this branch's only
backend change, `media.repository.ts`, transpiled by `up.sh` and mounted over
the image's copy (no docker build). `sma99-edge` (`edge.cjs`) publishes it on
127.0.0.1:3999. This branch's frontend runs through `next dev` on :4299. One
local user (`sma99@example.com`, `seed.sh`) signs in through the login form:
5 uploads (team-call.mp4 0:14, demo.mp4 1:05) and 3 generated files (a 0:03
clip), the generated ones shown by their stored hash name.

Design reference: `paper/media-library-light.png` (Paper "Postiz desk",
artboard "Media library (light)").

## Browser run (`run.sh` → `browser-run.txt`)

agent-browser (Chromium), 1440×900 and 390×844. Only the desk Media page and
its hand-off to Write.

- AC1, duration: video tiles read "▶ 0:14", "▶ 1:05", "▶ 0:03"
  (`1-library-durations.png`). The length comes from the file's metadata
  (`preload="metadata"`), so no column or migration. Screen readers hear
  "▶ Video, 0:14". Until the metadata loads, or if it can't be read, the tile
  still says "▶ Video".
- AC2, Use in new post: the details panel (and the phone dialog) has a "Use in
  new post" link first, then Download and Delete, as in Paper
  (`6-details-use-in-post.png`, `9-phone-details.png`). It opens
  `/write?media=<id>` (`7-write-with-media-id.png`). Write is still a
  placeholder, so nothing reads the id yet: **follow-up for SMA-82**, the
  Write media picker should attach `?media=<id>` on open.
- AC3, search by file name: the 280px "Search media…" field matches the
  name shown on the tile. "board" → board.png; the start of the generated
  video's stored name → that video (it has no original name; before this
  change it matched nothing); the start of team-call.mp4's stored name →
  "Nothing matches" (the tile shows team-call.mp4, not that name); "MP4" →
  the 3 videos; "zzz" → "Nothing matches" (`2-search-generated-name.png`).
  Stored names are random per seed, so `run.sh` and `api-checks.sh` read the
  search terms from the database.
- AC4, title once: the page has one `<h1>`, the 28px "Media" heading. The top
  bar shows "Media" as a 13px/600 crumb (a `<span>`), as in Paper. Only the
  Media page opts in (`DeskPage crumb`); other desk pages keep their title.
- AC5, filters: chips toggle. Generated + Video → 1 file (the generated clip,
  `3-filter-generated-video.png`); Uploaded + Video → 2; Uploaded + Images +
  Video → 5, both types meaning any type (`4-filter-uploaded-images-video.png`);
  All clears them (8). Search and chips combine ("png" + Generated + Images → the 2 generated images).
  The API keeps its single `kind` and `source` values: one choice in a group
  sends it, none or both send nothing.
- Top bar: "Search or jump to… ⌘K" (Paper's field) opens the existing command
  palette (`5-topbar-palette.png`). It is in the Media page's own actions, so
  the shared top bar is unchanged for other pages.
- Each video's length is read once: a tile that already renders the
  `<video>` (no thumbnail) takes it from that element; only tiles showing a
  thumbnail open a detached metadata-only `<video>`.

## API checks (`api-checks.sh` → `api-checks.txt`, session cookie)

`GET /media`: search matches the original name, or the stored name when
there is none, and still ANDs with `kind` and `source`.

## Guard proof (`guard-proof.sh` → `guard-proof.txt`, `x-calls.jsonl`)

From inside `sma99-backend` and `sma99-edge`, HTTPS to api.x.com,
api.twitter.com, upload.twitter.com, x.com and twitter.com fails
(ECONNREFUSED, pinned to 127.0.0.1); `sma99-backend` can't resolve any
outside host (example.com: EAI_AGAIN). The backend process's own
`POST https://api.x.com/2/tweets` is answered by the fake; any other X call is
refused. `x-calls.jsonl` is the fake X's request log: process preloads and
the guard check's two calls, nothing else. Nothing was published, scheduled
or created on any network or on the live Postiz.

## Other checks

- `pnpm test:unit` (vitest): `media.repository.spec.ts` passes (3 tests).
- `tsc --noEmit`: no errors in the changed files, frontend or backend.
- ESLint can't load the repo config on `smallcloud` either (the config loader
  crashes with "Converting circular structure to JSON"), so it wasn't run.
- No schema change, no new dependency.

## Left out (Postiz PM's OK in SMA-94)

Generate image, Prompt, Used in, Sort, and storage total / dimensions / size.
