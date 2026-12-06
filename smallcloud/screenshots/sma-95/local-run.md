# SMA-95 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, removed with `down.sh`): Postgres, Redis and
Temporal (`start-dev`), the backend and its edge relay, all `sma95-*`
containers. The backend runs the release image of this branch's base
(`smallcloud/postiz-app:v2.26.0-smallcloud.34`, built from 47f5c1ec) with this
branch's `apps/backend/dist` mounted over the image's. The frontend is
`next dev` from this branch on :4295. No orchestrator: the rail starts no
workflow.

`seed.sh` registers `sma95@example.com` through the real register route, then
adds two channels with no real token, in the order the QA pass found them:
- a half-set-up LinkedIn page (`inBetweenSteps`, not disabled), listed first;
- the desk's X channel `@viper_fx` (`sma95-x`).

## Nothing could post for real (`guard-proof.sh` → `guard-proof.txt`)

- Placeholder credentials only. No `.env` or `~/Projects/postiz` file was read.
  The channels hold `fake:fake`.
- `sma95-backend` is only on `sma95-internal`, a docker `--internal` network
  with no route out. It pins the five X hosts to `127.0.0.1`.
- From inside the backend without the preload, every X host gives
  `ECONNREFUSED` and `example.com` doesn't resolve.
- With the preload the backend runs with (`fake-x.cjs`), `POST
  https://api.x.com/2/tweets` hits the fake and every other X call is refused.
- `x-calls.jsonl` is the fake's log for the whole run. It holds the guard
  proof's probes and nothing else: loading the desk made no X call.

## Browser run (`browser-run.txt`)

agent-browser (Chromium) at 1440×900. Signed in through `/auth/login` as the
seeded user, at `/write`. Only the rail was checked, the part this PR changes.
Next's dev overlay is removed before each screenshot.

1. `1-rail-desk-channel.png`: with `GROWTH_DESK_INTEGRATION_ID=sma95-x`, the
   account row shows Tharshan, @viper_fx and the X icon. The LinkedIn page that
   comes first in `/integrations/list` is not shown. The rail is 232px
   (`--desk-rail: 232px`).
2. `2-rail-no-desk-channel.png`: the backend restarted with the variable
   unset. `GET /compose/channel` returns `{"integrationId":null}`. The row shows
   the signed-in user ("SMA95 Tester") with "No desk channel" and no platform
   icon, never another channel.

## Other checks

- `nest build` of the backend: passes.
- `tsc --noEmit` on the frontend: no errors.
