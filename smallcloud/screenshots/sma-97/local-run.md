# SMA-97 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, removed with `down.sh`): Postgres, Redis, Temporal
(`start-dev`) and the backend in `sma97-*` containers. The backend is the
release image of this branch's base (`v2.26.0-smallcloud.34`, built from
47f5c1ec): the change is frontend only. The frontend is `next dev` from this
branch on :4297. `seed.sh` registers one local test user
(`sma97@example.com`) through the real register route, adds a fake X channel
(token `fake:fake`) and uploads three images. The browser signs in through the
login form.

## Nothing could post for real (`guard-proof.sh` → `guard-proof.txt`)

- Placeholder credentials only (`X_API_KEY=sma97-placeholder`, …); no `.env`
  or `~/Projects/postiz` file was read.
- `sma97-backend` is only on `sma97-internal`, a docker `--internal` network
  with no route out, and pins `api.x.com`, `api.twitter.com`,
  `upload.twitter.com`, `x.com` and `twitter.com` to `127.0.0.1`.
  `sma97-edge`, a plain TCP relay, publishes it on `127.0.0.1:3997`.
- From inside the backend without the preload, every X host is
  `ECONNREFUSED` and `example.com` doesn't resolve (`EAI_AGAIN`). With the
  preload it runs with (`fake-x.cjs`, SMA-79's), `POST /2/tweets` hits the
  fake and every other X call is refused.
- `x-calls.jsonl` is the fake's whole request log: process preloads and the
  guard proof's probes, nothing else. Nothing in this run publishes.

## Browser run (`run.sh` → `browser-run.txt`, video `desk-dialog-keys.webm`)

agent-browser (Chromium), 1440×900 (900×900 for the media details dialog).
Every key is a real key press.

- **Connect a channel** (1, 2): the search field has focus on open; typing
  `lin` types into it (LinkedIn, LinkedIn Page) and the page stays on
  `/write/settings`. Esc closes it; it reopens with an empty search, all 23
  platforms, the field focused. With focus off the field, `n`, `g q` and `?`
  do nothing.
- **Delete confirm** on Media (3): `g q`, `?`, `n` and `[` do nothing: still
  `/library`, one dialog, rail unchanged. Esc cancels, the panel stays.
- **`?` sheet over the media preview** (4, 5): opened over the panel
  preview, `g w` does nothing, Esc closes the sheet and leaves the preview
  open; a second Esc (no dialog now) closes the preview.
- **Media details dialog** (below 1024px): `?` and `g q` do nothing; Esc
  closes it.
- **Palette**: Ctrl+K focuses its input; Ctrl+K again doesn't open a second
  one.
- **Media picker** (6, `/desk-kit`): its search field has focus on open.
  Esc in a search field with text clears the text first (the browser's own
  behaviour for `type=search`), the next Esc closes the picker.
- **No dialog open** (7): `n` → `/write`, `g q` → `/queue`, `g m` →
  `/library`, `?` opens the sheet, `[` collapses and expands the rail.
- **Three columns** (7, `compare-sheet.png` next to Paper's
  `paper/shortcuts-sheet.png`): Global, Editor (Focus mode) and Lists (New
  draft), as in Paper. The Write editor's and the lists' own shortcuts join
  those columns when those pages register them.

The media thumbnails are blank in the screenshots: `next dev` doesn't serve
the backend's local uploads. Nothing in this change touches them.

## Cause

- Only the palette and the sheet set the "blocked" flag, so every other desk
  dialog (Connect, the delete confirm, the media details, the picker) let
  shortcuts fire behind it. Now every `DeskDialog` counts itself open.
- A blocked shortcut still called `preventDefault`. The media preview's
  `escape` shortcut stayed registered under the `?` sheet and swallowed the
  Esc meant for it. Now a blocked plain key isn't prevented, so the dialog
  gets it. ⌘/Ctrl combos are still swallowed, so ⌘K doesn't open the
  browser's search.
- The dialog body carried `data-desk-autofocus` and came first in the DOM, so
  it took focus instead of the search field marked inside it.
- The Connect dialog kept its `query` state between openings.

## Other checks

- `tsc --noEmit` on the frontend: no errors.
- ESLint can't run in this repo: its config crashes, as on SMA-76 and SMA-81.
- No new dependency, no backend change, no schema change.
