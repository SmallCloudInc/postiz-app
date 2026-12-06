# Desk QA pass, 2026-12-06 (forge)

Release tested: `v2.26.0-smallcloud.32` (1d3f768a, includes SMA-94 / PR #39), the release after .31, run from its own Docker image. Live has since moved to `.33`. That release only adds SMA-77 (X quote posts: `x.dto.ts`, `x.provider.ts`), with no desk, media or growth-desk change, so these results hold for `.33`.

Scope change (Tharshan, mid-run): the old review board no longer needs to stay compatible with the desk. The SMA-74 old-board checks were dropped, and no old-board behavior is reported.

## Stack and safety

- `up.sh` / `seed.sh` / `down.sh`: qa-postgres, qa-redis and qa-temporal, plus qa-backend, qa-orchestrator and qa-frontend from the `.32` image. Throwaway values only.
- Nothing came from `~/Projects/postiz`, and no `.env` was read or copied. Two non-secret files there, the compose file (lines with key, secret, token or password filtered out) and the nginx cookie fix, were read once to see how the image runs.
- `guard-proof.txt` (from `guard-proof.sh`):
  1. **Credentials.** The only credential-like vars are `X_API_KEY` / `X_API_SECRET=qa-placeholder` and `JWT_SECRET=qa-local-only-not-a-secret`. Channel tokens are `fake:fake` or the mock's `mock-access-token`.
  2. **Egress.**
     - qa-backend and qa-orchestrator are only on `qa-internal`, a Docker `--internal` network. api.x.com, api.twitter.com, upload.twitter.com, x.com, twitter.com and example.com all fail DNS (`EAI_AGAIN`).
     - qa-frontend also needs a bridge to publish its port. It pins those five hosts to 127.0.0.1 (`ECONNREFUSED`).
     - The apps also preload `fake-x.cjs`. It answers `POST api.x.com/2/tweets` in-process with a fake id, refuses every other X URL, and stubs X's OAuth for Reconnect.
  3. **Channels.** Only fake X channels are left: @viper_fx (the `GROWTH_DESK_INTEGRATION_ID`), @hirecrew_app, and a disabled @old_account. A fake LinkedIn channel used for the "Setup not finished" state was deleted once the rule arrived.
  4. **Publish probe.** A "Post now" went through the real orchestrator and landed in the fake's log as `POST /2/tweets` with its text. The post is `PUBLISHED` with the fake id.
- Browser: Chrome for Testing 153 (new headless), 1440×900 and 390×844, light mode, driven by Playwright (`pw.cjs`, `t-*.cjs`). Signed in through the real `/auth` → Sign In → login form.
- Live (`t-live-smoke.*`, `70-live-login-smoke.png`): https://forge.tail87a29.ts.net:4007/auth/login, read-only, with no input or clicks. Result: 200, form present, 33 static assets OK, no console errors.
- Teardown: every qa-* container, volume and network is removed, and Chrome and the mock stopped.

## Results

| Ticket | Acceptance criterion | Result | Evidence |
|---|---|---|---|
| SMA-76 | Signed-in user sees the shell at `/write`; signed-out goes to login | PASS | 02, 01 |
| SMA-76 | Rail: each of the 8 items opens its page and is the only one marked current | PASS | 03-page-* |
| SMA-76 | `g`+letter (w q r p k m i), `[` rail, `]` panel, Ctrl+. focus, `n` new draft | PASS | 04, 05 |
| SMA-76 | Ctrl+K palette navigates; Esc closes it | PASS | 06, 06b, 62 |
| SMA-76 | `?` lists every registered shortcut | PASS (Close the preview shows only while a preview is open, by design) | 07 |
| SMA-76 | Shortcuts never fire while typing in an input | PASS | – |
| SMA-76 | Shortcuts don't fire behind an open dialog | **FAIL**, bug 1 | 63–66 |
| SMA-76 | Light tokens and text pass WCAG AA | PASS: every rendered text on all desk pages, palette, sheet and preview. Faint on subtle is 4.39, but no text uses that pair | t-contrast.cjs |
| SMA-76 | Dark theme AA | N/A: dark is "later"; Settings says so | – |
| SMA-76 | Old pages unchanged, no global CSS leak | PASS: no `.desk` root on classic pages, desk vars defined only under `.desk`; classic launches, media, settings, analytics and review render with no console errors | 08, 26-* |
| SMA-76 | Tokens match Paper | PASS for every colour; the rail is 220px vs Paper's 232px (design gap) | – |
| SMA-76 | `/desk-kit` is dev only | PASS: shows "page not found" (but HTTP 200, bug 7) | 10 |
| SMA-78 | Jitter 3:00 to 17:59, never early; DST 2026-11-01 and 2027-03-14; past slots excluded; taken slot is a 422 naming the post in ET and UTC; unit tests | PASS: 21/21 vitest in the `.32` image | – |
| SMA-75 | Same push twice gives the same rows; a concurrent duplicate ends as one row | PASS | t-growth-api.txt |
| SMA-75 | Unknown and text fields refused; caps enforced with nothing written | PASS | t-growth-api.txt |
| SMA-75 | Only the `GROWTH_DESK_INTEGRATION_ID` channel; @hirecrew_app refused | PASS | t-growth-api.txt |
| SMA-75 | Weekly push never sets or clears `verified*`; session box sets them; Social reads them back | PASS | t-growth-api.txt |
| SMA-75 | `prisma db push` adds only the two tables | Not re-run (deploy-time check; fresh DB pushed clean) | – |
| SMA-81 | X channel reconnected from the desk | PASS: Disconnected → Reconnect → X consent (stand-in) → callback → `/write/settings`, "Channel Updated", Connected; same row, `refreshNeeded=false`, new token, no new row | 20–23 |
| SMA-81 | Statuses: Connected, Disconnected, Setup not finished (Finish setup → classic), Disabled | PASS | 20 |
| SMA-81 | Connect a channel dialog (23 platforms, search, X goes to consent as a new connection) | PASS, with bugs 1 and 5 | 24, 25, 29 |
| SMA-81 | Every Classic link opens (Settings, Media, Analytics, Review history, Articles → classic editor) | PASS | 26-*, 27 |
| SMA-81 | Theme row (Light) and Show all | PASS | 20 |
| SMA-94 | Desk Media lists the same media as classic | PASS: 11 = 11, same order | 40, 41 |
| SMA-94 | Filters All 11 · Uploaded 7 · Generated 4 · Images 9 · Video 2; search; search+filter | PASS | 42-*, 43 |
| SMA-94 | Total count across pages (42 files, 18 a page, 3 pages); a filter change resets to page 1 | PASS | 52, 53 |
| SMA-94 | Upload (button, Ctrl/⌘+U, drop), preview panel, alt text saved, download, delete with confirm, Esc cancels | PASS | 44–48 |
| SMA-94 | Empty state | PASS | 57 |
| SMA-94 | Loading state | PASS (neutral "Drop files anywhere to upload", no flash of "0 files") | 55 |
| SMA-94 | Error state | **FAIL**, bug 2 | 56 |
| SMA-94 | Phone: tap opens the details dialog; rail behind a menu | PASS | 58, 59 |
| SMA-94 | API: `total`, kind and source combine, bad values 400; public API unchanged (no `total`) | PASS | – |
| SMA-94 | Classic `/media` unchanged, no filters | PASS | 40, 60 |
| SMA-94 | Write media picker opens the library and inserts | **Not testable in the release**: it mounts only in `/desk-kit` (404 in production), and Write is a placeholder until SMA-82 | – |
| SMA-94 | Media in the desk nav (`/library`, `g m`, current) | PASS | 03-page-media |
| Live | Login page and static assets load, no console errors | PASS | 70, t-live-smoke.txt |

## Bugs

1. **Major: global shortcuts fire behind open modal dialogs.** (63, 64, 65, 66)
   - Steps: `/write/settings` → Connect a channel → type `lin` (the search field isn't focused when the dialog opens). Or: Media → select a file → Delete → press `g` `q`.
   - Expected: keys go to the dialog (or do nothing); the dialog stays open.
   - Actual: `n` goes to `/write` and `g q` to `/queue`, and the dialog closes. `[` toggles the rail behind the dialog, and `?` stacks the shortcuts sheet on top of it.
2. **Minor: a failed media load shows the empty state.** (56)
   - Steps: `GET /media` returns 500 (simulated).
   - Expected: an error with a retry.
   - Actual: "0 files" and "No media yet — Upload images…". It reads as if the library were empty.
3. **Minor: Esc doesn't close the `?` sheet while a media preview is open.** (50)
   - Steps: Media → select a file → `?` → Esc (twice).
   - Expected: the sheet closes.
   - Actual: it stays open, and shortcuts such as Ctrl+U are blocked behind it. Only its close button works. With no preview open, Esc works.
4. **Minor: the rail's account row isn't the desk channel.** (02)
   - It shows the first non-disabled channel in list order, even one between setup steps or disconnected; here a LinkedIn page. The code comment says "first connected channel", and the desk is @viper_fx (`GROWTH_DESK_INTEGRATION_ID`).
5. **Minor: the Connect a channel dialog keeps its old search.** (30)
   - Steps: search `lin`, Esc, reopen.
   - Actual: still filtered to LinkedIn.
6. **Minor: the "▶ Video" badge wraps on a generated video tile.** (61)
   - Next to "✦ Generated", it breaks into a cramped two-line pill.
7. **Minor: `/desk-kit` answers HTTP 200 with the not-found page in production.** (10)
   - Users see "not found", but the status should be 404.

## Design gaps vs Paper ("Postiz desk")

- **Media:**
  - Video tiles show "▶ Video" where Paper shows the duration ("▶ 0:14").
  - The meta row has type and date but not dimensions or size ("PNG · 1600×900 · 412 KB").
  - No "Use in new post" button, and no storage total in the summary.
  - Generated files show hash names, since they have no original name.
  - (Prompt, Used in, Sort and Generate image were left out with Postiz PM's OK.)
- **Media top bar:** a big "Media" title repeats the H1. Paper has a small crumb and a "Search or jump to… ⌘K" field.
- **Media filters:** one choice at a time, so there's no "generated videos" view, though the API supports it.
- **Generated badge tooltip:** a native `title`, not the desk Tooltip.
- **`?` sheet:** one column, with page shortcuts (Upload media) filed under Global. Paper groups Global, Editor and Lists in three columns.
- **Rail width:** 220px; Paper's token is 232px.
- **Settings:** has no Paper artboard. It follows the Queue layout; the classic "Open ↗" links show an external icon but open in the same tab.
- **Placeholder pages:** Write, Queue, Research, Replies, Weekly and Insights are placeholders until their tickets.
