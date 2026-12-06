# SMA-98 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, `seed.sh`, removed with `down.sh`): Postgres, Redis,
Temporal (`start-dev`), the backend and three frontends, all `sma98-*`
containers on the release image of this branch's base
(`smallcloud/postiz-app:v2.26.0-smallcloud.34`, built from 47f5c1ec):

- `sma98-frontend-before`: the image's own frontend, i.e. the bug.
- `sma98-frontend`: this branch's `next build` (`.next` mounted over the
  image's), served by `next start`.
- `sma98-frontend-dev`: this branch's worktree under `next dev`.

SMA-98 changes only the frontend, so the backend is the image's own. One
throwaway user, `sma98@example.com`, registered through the real register
route (`seed.sh`), with one fake X channel (token `fake:fake`).

## Nothing could post for real (`guard-proof.sh` → `guard-proof.txt`)

- Placeholder credentials only (`X_API_KEY=sma98-placeholder`, …); no `.env`
  or `~/Projects/postiz` file was read.
- The backend and the frontends are only on `sma98-internal`, a docker
  `--internal` network with no route out, and pin `api.x.com`,
  `api.twitter.com`, `upload.twitter.com`, `x.com` and `twitter.com` to
  `127.0.0.1`. Only `sma98-edge`, a plain TCP relay that publishes the backend
  (`:3998`) and the two branch frontends (`:4998`, `:4997`) on 127.0.0.1, is
  also on a routed network.
- From inside each app container, without the preload, every X host is
  `ECONNREFUSED` and `example.com` doesn't resolve (`EAI_AGAIN`).
- With the preload the apps run with (`fake-x.cjs`), `POST
  https://api.x.com/2/tweets` is answered by the fake and every other X call
  is refused. `x-calls.jsonl` is the fake's request log for the whole run:
  process start-ups and the guard-proof probes only (body `{}`); nothing in
  the run posted. The dev container runs as a non-root user and couldn't
  append to the root-owned log file, so its probes appear only in
  `guard-proof.txt`, where they were refused or answered by the fake as well.

## Status codes (`status-run.sh` → `status-run.txt`)

From inside `sma98-edge`, signed out and with the seeded user's session:

| | `/desk-kit` signed out | `/desk-kit` signed in |
|---|---|---|
| before (release image) | 307 to `/auth` | **200** ("Desk kit" title, not-found body) |
| after, production build | **404** | **404** |
| after, `next dev` | 307 to `/auth` | 200, renders the kit |

`/desk-kit/anything` is 404 in production for both, and `/write` is
unchanged (307 signed out, 200 signed in).

## In the browser (agent-browser, Chrome)

Signed in through the login form as `sma98@example.com` on the production
build (`:4998`):

1. `1-prod-signed-in-desk.png`: `/write` loads for the signed-in user (200).
2. `2-prod-desk-kit-404.png`: `/desk-kit`, navigation status 404
   (`performance.getEntriesByType("navigation")[0].responseStatus`), the
   not-found page, `noindex`.
3. `3-dev-desk-kit.png`: the same session on `next dev` (`:4997`):
   `/desk-kit` is 200 and renders the desk kit.
