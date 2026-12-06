# SMA-79 local run (2026-12-06, forge)

Throwaway stack (`up.sh`, removed with `down.sh`): Postgres, Redis, Temporal
(`start-dev`), the backend and the real orchestrator worker, all `sma79-*`
containers. The app containers run the release image of this branch's base
(`smallcloud/postiz-app:v2.26.0-smallcloud.33`, built from 318fff2e) with this
branch's `apps/backend/dist` and `apps/orchestrator/dist` mounted over the
image's (same lockfile, same Prisma schema). `STRIP_LINKS_FROM_X_POSTS=true`
as on forge, `GROWTH_DESK_INTEGRATION_ID=sma79-x`.

## Nothing could post for real (`guard-proof.sh` → `guard-proof.txt`)

- Placeholder credentials only (`X_API_KEY=sma79-placeholder`, …); no `.env`
  or `~/Projects/postiz` file was read. The channels are fake rows with token
  `fake:fake`.
- `sma79-backend` and `sma79-orchestrator` are only on `sma79-internal`, a
  docker `--internal` network with no route out, and pin `api.x.com`,
  `api.twitter.com`, `upload.twitter.com`, `x.com` and `twitter.com` to
  `127.0.0.1`. The only container also on a routed network is `sma79-edge`, a
  plain TCP relay to the backend on `127.0.0.1:3979`.
- From inside both containers, without the preload, every X host is
  `ECONNREFUSED` and `example.com` doesn't even resolve (`EAI_AGAIN`).
- With the preload the apps run with (`fake-x.cjs`), `POST
  https://api.x.com/2/tweets` is answered by the fake, every other X call is
  refused. `x-calls.jsonl` (copied from the container log) is the fake's request log for the whole run: one
  real `POST /2/tweets` (step 14, Post now) and the probes of the guard proof.

## The routes (`run.sh` → `local-api-run.txt`)

One throwaway user registered through the real register route
(`sma79@example.com`, `seed.sh`); every call uses its session, as the desk
does. Sunday Dec 6, 8:17 AM ET; Sunday slots are 10:00, 13:00, 16:00, 20:00 ET.

1. `GET /compose/slots`: 38 slots over today plus 6 days. A post queued on the
   channel through the public API (not the desk) takes the 1:00 PM slot.
   `days=15` is a 400.
2. Draft: two thread parts as plain text (a blank line, `<b> &` kept as
   text), a picture on the second part, a quote. Stored as
   `<p>Draft one…</p><p></p><p>Line three &lt;b&gt; &amp; more</p>`; card
   `planned`, `origin: compose`; no workflow.
3. `mode: next`: the 10:00 AM slot, published at 10:14:00 (jitter); card
   `scheduled`; workflow `post_<id>` running with its timer firing at the
   `publishDate`.
4. `mode: slot`: 4:00 PM. The 1:00 PM slot (taken) and 4:01 PM (not a slot)
   are 422, and nothing is saved.
5. Links rule: his link is stripped from the stored text, `quoteUrl`
   (`twitter.com/…?s=20`) became `quote_tweet_id`. A URL that is not a post
   on X is 422; queueing without `who_can_reply_post` fails the channel's
   settings check (400).
6. The queue in slot order, and the four slots of today taken.
7. **Top** of the draft: it takes 10:00 AM, the three queued posts move back
   one slot each, the last one to the next free slot (Mon 8:30 AM). Four
   posts, four distinct slots, each with a new jitter and each workflow's
   timer at its new `publishDate`. Top of the last queued post: the same
   shift.
8. **Reorder**: ids that are not the first N queued posts, or a duplicate, are
   422 "The queue changed…" with the current queue; the right ids swap the two
   slots they hold, with new jitters and restarted workflows.
9. **Move** to an exact slot (Mon 10:30 AM), to a taken slot (422), then to
   the next free slot; `slot` and `position` together are a 400.
10. **2-minute lock** (the first queued post's `publishDate` set to now + 90s
    in the database to play a post about to go): move, unschedule, edit and a
    reorder that moves it are 422 "due within 2 minutes"; the queue marks it
    `locked: true`; Top of the last post leaves it in its slot and shifts the
    others.
11. **Unschedule**: the post is a draft again, its card `planned`, its
    workflow `TERMINATED`, and its slot is free in `GET /compose/slots`.
    Unscheduling a draft is a 400.
12. **Delete**: a queued post is a 400; the draft is deleted with its card.
13. **Update** of a queued post in its own slot (and a second part added):
    `publishDate` unchanged, the card unchanged.
13b. A queued post **saved into another slot** (`POST /compose` with its
    `postId`): saved with type `update`, then one awaited restart, its timer
    at the new `publishDate`; `mode: next` on a queued post keeps its slot;
    saved as a draft, its workflow is `TERMINATED`; moved back with
    `PUT …/slot`, it runs again.
14. **Post now** with a link and a quote: the worker published it through the
    fake X, which got `Posted now with a link https://x.com/i/status/…`: his
    link stripped, the quote link appended. Card `scheduled`.
15. The final queue: every workflow running, each timer at its post's
    `publishDate`.

## Review fix

A review of the first version found that re-saving a queued post through
`createPost(type 'draft')` fires a workflow stop that nothing waits for, which
could stop the run restarted right after it. A queued post is now saved with
type `update` (no workflow call) and restarted once, awaited (step 13b). Top
and reorder also check that every slot they move into is free of posts
outside the move, and Top refuses a post whose slot has started.

## Unit tests

`pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/compose
libraries/nestjs-libraries/src/database/prisma/compose-slots
libraries/nestjs-libraries/src/integrations/social/x.provider.spec.ts`
