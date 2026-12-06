# SMA-81 local run (2026-12-06, forge)

Throwaway stack (`env.sh`): Postgres, Redis and Temporal in `sma81-*`
containers, the backend built from this branch on :3981, `next dev` on :4281.
`setup.sh` registers a local test user (`sma81@example.com`) and adds two fake
X channels with no real token: @viper_fx, disconnected (`refreshNeeded`), and
@hirecrew_app, connected. Browser: agent-browser (Chromium) at 1440×900.
Next's dev overlay is removed before each screenshot.

## X's OAuth, stubbed

A reconnect needs X's OAuth, and this run uses no X app and no real account.
`mock-x.cjs` is preloaded into the throwaway backend
(`node -r mock-x.cjs main.js`). It replaces the three twitter-api-v2 calls the
X provider makes to connect: `generateAuthLink`, `login` and `v2.me`.
`mock-x-authorize.cjs` serves the stand-in for X's consent page on :4381. Its
"Authorize app" link sends the browser back to the real callback page with a
verifier, as X does. Everything else is the real code:

- the desk button;
- `GET /integrations/social/x?refresh=…&redirectUrl=…`, with its Redis state;
- the `/integrations/social/x` callback page;
- `POST /integrations/social-connect/x`, which updates the channel;
- the redirect back to the desk.

Neither file is app code. Both live only here, as evidence.

## Browser run (`browser-run.txt`, video `reconnect-x.webm`)

- **AC1, an X channel reconnected from the desk** (video and screenshots 1 to 3):
  - `/write/settings` shows @viper_fx as Disconnected, with a primary Reconnect button.
  - Reconnect opens X's consent page (stubbed). Authorize returns through the
    real callback to `/write/settings`, with the toast "Channel Updated".
  - The channel now shows Connected.
  - In the database, the same `Integration` row has `refreshNeeded=false`
    and a new token. No row was added.
- **AC2, every Classic link opens.** Each one was clicked and landed on its
  page:
  - Settings → `/settings`
  - Media → `/media`
  - Analytics → `/analytics`
  - Review history → `/review`
  - Articles → `/launches`, where Create Post opens the editor with X's
    Article type
- **Connect a channel** (4, 5):
  - The dialog lists the 23 platforms that connect with a plain OAuth
    redirect, and search filters them.
  - Picking X goes to X's consent page (stubbed). Redis holds
    `redirect:<state>` = `/write/settings` and no `refresh` key, so it is a
    new connection.
- **Shortcut help** (6): Show all opens the `?` sheet.
- **Palette** (7): Ctrl+K "sett" lists Settings.
- **Rail**: the rail's Settings link now opens `/write/settings`, and Settings
  is the only rail item marked current there.

## Other checks

- `tsc --noEmit` on the frontend: no errors.
- `next build` passes, and `/write/settings` is in the route list.
- ESLint can't run in this repo: its config crashes with "Converting circular
  structure to JSON" (as on SMA-76).
- No new dependency, no backend change, no schema change.

## Design

The Paper file "Postiz desk" has no Settings artboard. The page is built only
from the desk's own components and tokens, in the Queue screen's layout
(`paper/queue-up-next-light.png`): a 640px column, section headings, and
bordered list cards with rows. Light only.
