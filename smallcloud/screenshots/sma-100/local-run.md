# SMA-100 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, removed with `down.sh`): Postgres, Redis and
Temporal in `sma100-*` containers, and the backend from the release image
`v2.26.0-smallcloud.34`. This branch changes no backend code. The frontend is
`next dev` from this branch on :4100. There is no orchestrator, so no
workflow can run and nothing can publish.

The backend is only on the `--internal` network `sma100-internal`, with no
route out, and pins api.x.com, api.twitter.com, upload.twitter.com, x.com and
twitter.com to 127.0.0.1. `guard-proof.txt` (from `guard-proof.sh`) shows the
placeholder credentials, the networks, and that a POST to X from inside the
backend fails. It also shows the two seeded channels with token `fake:fake`
and 0 posts.

Fixtures: one local test user, `sma100@example.com`, registered through
`POST /auth/register` and signed in through the login form. Two fake
channels: X "Desk Test" (connected) and LinkedIn Page "Setup Test", left
mid-setup (`inBetweenSteps`) so the desk shows its "Finish setup" classic link.

## Browser run (`run.sh` → `browser-run.txt`)

Run with agent-browser (Chromium) at 1440×900. Each link is clicked, and the
log records the tab count before and after, the desk tab's URL afterwards,
and the new tab's URL and first heading.

- **AC1, classic links open in a new tab.** Each link below has
  `target="_blank" rel="noopener noreferrer"`. Clicking it opens a second tab
  on the classic page, and the desk tab stays on `/write/settings`:
  - Settings → `/settings`, Media → `/media`, Analytics → `/analytics`,
    Review history → `/review`, Articles → `/launches`
  - Finish setup → `/launches?added=linkedin-page&continue=sma100-li`
  - the "Classic Postiz" link in Connect a channel → `/launches`. The dialog
    stays open in the desk tab.
- **AC2, in-desk links still open in the same tab.** The rail's Queue, Write,
  Media and Settings links have no `target`. Each one navigates the same tab,
  and the tab count stays at 1.

The classic Finish setup page shows "Application error" for the fake
LinkedIn Page: `ContinueProviderComponent` expects the list of pages from
LinkedIn, and here LinkedIn can't be reached. The page opens at the right
URL in a new tab, which is what this issue covers. The crash comes from the
fixture.

Screenshots: `1-desk-settings.png` (the page), `2-classic-settings-new-tab.png`
(classic Settings in the new tab), `3-connect-dialog.png`,
`4-back-on-settings.png`.

## Not changed

The desk rail's own "Classic Postiz" link (shared by every desk page) still
opens in the same tab. Postiz PM said to leave it out of this issue
(2026-12-06) and treat it as a possible follow-up.

## Other checks

- `tsc --noEmit` on the frontend: no errors.
- No new dependency, no backend change, no schema change.
- No visual change: the links keep the same look, external icon included.
