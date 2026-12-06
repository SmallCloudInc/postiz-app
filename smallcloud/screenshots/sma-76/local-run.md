# SMA-76 local run (2026-12-06, forge)

The throwaway stack is described in `env.sh`:
- Postgres, Redis and Temporal in `sma76-*` containers.
- The backend on :3976 and `next dev` on :4276.
- One user registered through `POST /auth/register`.
- `setup.sh` adds a fake X channel (no real token, profile `viper_fx`) and a
  5-day posting streak, so the rail shows the account the way the Paper
  design does.

Nothing here talks to a social network. The browser is agent-browser
(Chromium) at 1440×900. The kit is shot at 1440×2300 and mobile at 390×844.
Next's dev overlay is removed before each screenshot.

Design: the Paper file "Postiz desk". Light mode only (Tharshan,
2026-12-06); the dark artboards are marked "later, not in v1". `paper/`
holds the artboards exported from Paper. `compare-*.png` puts each one next
to the app.

## Browser run (`browser-run.txt`, video `desk-shell-flows.webm`)

- AC1: logged out, `GET /write` → 307 to `/auth`. Logged in, `/write` shows
  the shell and its placeholder.
- AC3:
  - Ctrl+K, typing "go to q" and Enter goes to `/queue`.
  - `g r` goes to `/research` and `g w` to `/write`.
  - `?` lists all 13 registered shortcuts.
  - With the sheet open, `g q` and `[` do nothing.
  - Typing ` gq?n[` in an input types exactly that and triggers nothing.
  - Ctrl+Enter in the editor textarea fires its opt-in shortcut. It does not
    fire in another input or on the page.
- Focus mode (Ctrl+.) hides the rail and the side panel, `[` collapses the
  rail to 56px, and `]` hides the side panel.
- A toast with Undo shows (5).
- AC4:
  - The "Classic Postiz" link opens `/launches`.
  - The classic calendar loaded fresh (12) and reached from the desk (13)
    differ only in the hovered Settings button (0.1% of pixels).
  - No `--desk-*` variable resolves outside `.desk`.
- Mobile: the menu button opens the rail as a drawer. Focus moves into it
  and Escape closes it.

## Other checks

- AC2 contrast: every token text pair passes WCAG AA (`contrast.txt`, 20
  light pairs, lowest 4.70:1).
- `tsc --noEmit` on the frontend: no errors.
- `next build`: passes.
- ESLint can't run in this repo. Its config crashes with "Converting circular
  structure to JSON" before linting any file, including files this PR
  doesn't touch.
- AC5: no new dependency; `package.json` and the lockfile are unchanged.

## Screenshots

1. `1-write-shell.png`: the shell at `/write`.
2. `2-command-palette.png`: ⌘K filtered by "go to q".
3. `3-shortcuts-sheet.png`: the `?` sheet.
4. `4-kit.png`: `/desk-kit`, every component (development only).
5. `5-toast.png`: the desk toast with Undo.
6. `8-rail-collapsed.png`: the collapsed rail.
7. `9-focus-mode.png`: focus mode.
8. `10-mobile.png` and `11-mobile-rail-open.png`: 390px wide.
9. `12-classic-calendar-fresh.png` and `13-classic-calendar-after-desk.png`:
   the leak check.
10. `compare-1-shell.png` to `compare-5-mobile.png`: Paper next to the app.
