# SmallCloud fork of Postiz

This is SmallCloudInc's fork of [gitroomhq/postiz-app](https://github.com/gitroomhq/postiz-app) (AGPL-3.0). It runs our self-hosted Postiz on forge.

## Branches

- `smallcloud` (default): our code. Upstream release plus our changes. Deployed from here.
- `main`: a plain mirror of upstream `main`. Never commit to it.

Remotes: `origin` is our fork; upstream is `gitroom`. Never open a PR against gitroomhq/postiz-app: pass `-R SmallCloudInc/postiz-app` to `gh`, base `smallcloud`.

Our changes go in as PRs to `smallcloud`, one per change, so each can be dropped or sent upstream on its own.

## Taking an upstream release

```sh
git fetch gitroom --tags   # upstream; not named "upstream" so T3 and gh treat this repo as SmallCloudInc/postiz-app
git checkout smallcloud
git merge vX.Y.Z          # resolve conflicts, keep our changes
```

Then build and deploy as below. Read the release notes first: a release can change the database schema.

## Build and deploy (forge)

The deploy config (compose file, `.env`, nginx fix) lives in `~/Projects/postiz`, a separate local repo. It runs the image this repo builds. Roll out with:

```sh
cd ~/Projects/postiz-app
./smallcloud/deploy.sh --dry-run      # what would ship, and the release tag
./smallcloud/deploy.sh
```

It fast-forwards `smallcloud` to `origin/smallcloud`, then:

1. refuses when the Prisma schema changed since the running image (exit 10; `prisma db push` runs at start, so a rollback can't undo it). Needs Tharshan's OK, then `--allow-schema-change`;
2. refuses when a scheduled post is due within 20 minutes (exit 11; try later);
3. tags `vX.Y.Z-smallcloud.N` (pushed), backs up the database to `~/Projects/postiz/backups/deploy-<tag>-*.dump`, builds with `build.sh`;
4. swaps the `postiz` container only, waits for healthy; if not, rolls back to the previous image (exit 20);
5. commits the compose change in `~/Projects/postiz` and keeps the three newest images.

After a deploy, update `deployed` and `deployed_on` on the wiki note `project-postiz`.

## Releases

Tag each deployed commit `vX.Y.Z-smallcloud.N` (upstream version, our build number), then build: the image gets that tag.

## Local uploads

With `STORAGE_PROVIDER=local`, publishing reads our own uploads from disk (`localMediaFile()` in `libraries/nestjs-libraries/src/upload/local.media.file.ts`, used by `updateMedia`) instead of fetching `FRONTEND_URL`, which the SSRF guard blocks on a private host. This replaced the Postgres triggers and the `/uploads/uploads` symlink we used before the fork. `getImageDimensions` (Dribbble, TikTok, Pinterest, Tumblr) still fetches over HTTP; fix it the same way if we add one of those channels.

## Review board API (`/public/v1/reviews`)

The API key can plan, read and ingest stats; approving and scheduling stay on the session routes (the board).

### Dates and times

- Slots are stored in UTC, and responses return them in UTC (`plannedSlot`, `publishDate`).
- Day filters (`GET /public/v1/reviews?date=`, `replaceDay`) are dates in the request's `timezone`, America/New_York by default, which is the same as America/Toronto (ET). Pass `timezone=America/Toronto` to be explicit.
- So an 8 PM ET post has a UTC date of the next day: planned for Tue Dec 8 at 20:00 ET, its `plannedSlot` is `2026-12-09T01:00:00.000Z`, and it is listed under `date=2026-12-08`, not `2026-12-09`. Filtering by the ET date is correct.
- `GET /public/v1/reviews` returns the ET day it read (`date`, `timezone`) next to each card's UTC `plannedSlot`; a refusal describes a slot in both, e.g. `Tue Dec 8, 2026 9:30 AM ET (14:30 UTC)`.

### `POST /public/v1/reviews/plan-day`

- **Idempotent.** A post without `postId` is a new card. If a card already exists in that slot (same UTC time) on the same channel, or another new post in the request has that slot and channel, the request is refused with a 422 that names the card and says to pass its `postId` or use `replaceDay`. Another channel at the same time is fine.
- **Upsert.** A post with `postId` updates that card and keeps the id (planned, flagged and revising cards only).
- **Replace the day.** `replaceDay: "YYYY-MM-DD"` (in `timezone`): every post in the request must be on that day. The day's `planned` draft cards that are not in the request are removed. Approved, edited, flagged, revising and scheduled cards stay, and are listed in `skipped` with their status and the reason. Sending the same request twice changes nothing the second time.
- **Remove.** `remove: ["<postId>", ...]` removes planned draft cards (the draft is deleted, its card goes with it). A card that is not `planned`, a post that is not a single draft, an unknown id, or an id that is also in `posts` refuses the request with a 422. `posts` can be empty or left out.
- The whole request is checked before anything is written. The response is `{ boardDate, boardUrl, posts, removed: [{ postId, plannedSlot }], skipped: [{ postId, status, state, plannedSlot, reason }] }`, plus `replaceDay` and `timezone` when replacing a day. Nothing is approved, scheduled or published.

### Board URL

- `boardUrl` is `<FRONTEND_URL>/review?date=YYYY-MM-DD`: the `/review` board on that ET day. It needs a Postiz session (log in first); the API key doesn't open it. There is no board id: the ET date is the board.
- `GET /public/v1/reviews` returns the `boardUrl` of the `date` it read. With the default timezone (or America/Toronto) that is the same ET day it filtered by. The board always shows ET days, so with another `timezone` it opens the ET day with the same date.
- `plan-day` returns `boardDate` and `boardUrl` for `replaceDay` (the board on that date), or else the ET day of the earliest slot planned or removed. Each post in `posts` also has the `boardUrl` of its own ET day, for a request that plans more than one day.

### Card fields

- Each post in `plan-day` can have `format`, `notes` and `source`. They are stored on the card (`PostReview.card`), returned in the `plan-day` response, and echoed by `GET /public/v1/reviews` on every card, `null` when not set. Nothing in Postiz acts on them; they are for Social.
- `format` is one of `build_log`, `how_to`, `wins_list`, `other`; any other value is refused with a 400. To add a format, add it to `REVIEW_CARD_FORMATS` in `libraries/nestjs-libraries/src/dtos/reviews/plan.day.dto.ts`. The column stores it as text, so existing cards need no migration.
- `notes` (up to 5000 characters) and `source` (up to 2000, e.g. a commit, issue or URL) are freeform.
- Each plan of a post replaces all three: a field left out of a re-plan is cleared.
- `settings` is the post's provider settings, as in `POST /public/v1/posts` (for X, e.g. `who_can_reply_post`). Postiz checks the keys it knows for the channel and stores the whole object on the post, unknown keys included. `GET /public/v1/reviews` echoes it as `settings`, every key kept, except `__type`, which Postiz adds itself. Card fields go in `format`, `notes` and `source`, not in `settings`.

### Cards written in the desk (`origin: "compose"`)

Every post he writes in the growth desk gets a review card, so it gets its stats wakes (below) and Social can match it to its post by `postId` (SMA-74). The desk's routes (SMA-79's `POST /compose`) write it through `ReviewsService.saveComposeCard(orgId, postId, plannedSlot)`, once the post itself is saved, queued or published.

- **The card.** `card` is `{"origin":"compose"}`. His text (the first post of a thread, as plain text) is variant A and `originalText`; `selectedVariant` is `A` and `approvedText` stays empty. Status `planned` while the post is a draft, `scheduled` once it is queued, published or failed. `plannedSlot` is the nominal slot he picked, e.g. 1:00 PM ET, or the time he pressed Post now. Every save writes the card again; its stats are kept.
- **Order.** Write the card before the post can publish: save the draft, write its card, then queue it or Post now, and write the card again. A post confirmed published with no card starts no stats wake.
- **Reads.** `GET /public/v1/reviews`, `GET /public/v1/reviews/range` and `GET /reviews` return `origin` on every card: `"compose"` on a desk card, `null` on every other one (planned with `plan-day` or `plan-replies`, or backfilled). Nothing else about existing cards changed.
- **The board leaves them alone.** Hook flip (`PUT /reviews/:postId/variant`) and a drag (`PUT /reviews/:postId/slot`) are a 400; a save in the board's post editor (`editor-save`) takes the saved text as his text (no `approvedText`, status from the post's state) and keeps the nominal slot; Approve day lists a desk draft in `refused` ("It was written in the desk, schedule it there") and never queues it at its card's slot; `plan-day` refuses to re-plan or `remove` one (422), keeps it when replacing its day (`skipped`), and refuses a new post in its slot on the same channel. `saveComposeCard` refuses a post whose card was not written in the desk.
- No Prisma schema change.

### Timestamps

What each time on a card means (all stored and returned in UTC; the `...ET` fields of `/range` show the same instant in ET):

- **`plannedSlot`** (card): the slot it was planned for. For `plan-day` cards, the slot Social planned (a drag on the board moves it). For desk cards, the nominal slot he picked, without jitter, or the time he pressed Post now. For reply cards, midnight ET of their day, not a time to post. For backfilled cards, the post's `publishDate`. It decides which ET board day a card is on.
- **`publishDate`** (post): when the post goes out, or went out. For a desk post, the jittered time (a 1:00 PM slot posts around 1:07). Approve day sets it to the card's slot. Post now and a reply's Send set it to the moment they were pressed. For a draft it is only the date the draft holds, not a publish time: read `state` (or `publishStatus` on `/range`) before treating it as one. Postiz doesn't change it when the publish is confirmed.
- **Publish confirmation:** `state: PUBLISHED` with a `releaseId` that is not `missing`. Only then do `releaseURL` and `releaseId` come back on a card, and only then does the stats wake start; its `publishedAt` is the time of that confirmation (see Stats wake). Post has no published-at column.
- **`statsUpdatedAt`**: the `capturedAt` of the newest snapshot `ingest-stats` stored; `null` until the first one.
- **`takingOff`**: `false` until a snapshot sets it, and then never cleared. With `statsUpdatedAt: null` it means no data yet, not "didn't take off".
- **X Articles.** An article saved as a draft on X (`article_status` not `published`) is `PUBLISHED` in Postiz with the article's draft id as `releaseId` and `https://x.com/i/articles` (X's drafts list) as `releaseURL`. That is not a status: it starts no stats wake, and `GET /reviews` returns those two fields as they are. A published article has the tweet's status id and `https://twitter.com/<handle>/status/<id>`, like any post.

### Reply suggestions (`POST /public/v1/reviews/plan-replies`)

Reply drafts for an ET day, shown in a Replies section on `/review?date=` apart from the timeline. Each one is a draft post with a review card whose `card` JSON has `kind: "reply"`; nothing here sends, schedules or approves a reply. Only Send on the board does (below).

- **Request.** `{ date: "YYYY-MM-DD" (ET), replies: [...], remove: ["<postId>"] }`. Each reply: `integrationId`, `text` (the draft, links allowed), `targetPostId`, `targetUrl`, `targetText` (the full text, e.g. X's `note_tweet`), `authorHandle`, optional `authorFollowers`, `whyReply`. A reply with `postId` re-plans that reply card and keeps its id (planned cards only, so an edit on the board is never overwritten).
- **Checks.** The whole request is checked first; every problem comes back in one 422 (`message`, `errors` with `index` into `replies`), as in `plan-day`. A past `date` is refused. A day holds at most 5 active reply cards (not dismissed, not published), counting the cards that stay, the ones re-planned onto it and the new ones. The count is read before the writes, so two requests for the same day at the same moment could pass it together, like plan-day's slot check (SMA-64). `remove` only takes planned reply cards.
- **Response.** `{ boardDate, boardUrl, replies, removed: [{ postId, plannedSlot }], skipped }`, as in plan-day.
- **Read.** `GET /reviews` and `GET /public/v1/reviews` return the day's reply cards in `replies`, next to `posts`, dismissed ones included with their `status`: `originalText`, `approvedText` (his edit, as for posts), `plannedText`, the target and author fields, `state`.
- **Links.** Reply drafts keep their links, even with `STRIP_LINKS_FROM_X_POSTS` on: `plan-replies`, the card's Save and Send save them through `PostsService.createPost` with `keepLinks`, which only the review board passes. Every other save (calendar, post editor, public API, `plan-day`) still strips them. Reply cards planned before SMA-69 have a stripped draft; the board shows, and Send publishes, `plannedText` (as Social sent it, links kept) until he edits the card.
- **Board.** A reply card is edited on the card, never in the post editor, which could schedule the draft as a post of its own rather than a reply. Save (`PUT /reviews/:postId/reply-text`, session only) saves the draft through `PostsService.createPost`, always as a draft, then records it like `editor-save`: `originalText` stays, the edit becomes `approvedText`, status `edited`. Dismiss (`POST /reviews/:postId/dismiss`, session only) sets `status: dismissed`: the card leaves the board, the API can't re-plan or remove it, and its draft stays a draft, off the calendar. Hook flip, drag, Approve day and `plan-day` leave reply cards alone, and their drafts stay off the calendar.
- Cards are stored at midnight ET of their day (`plannedSlot`), so day filters find them; it is not a time to post. Read replies with the default timezone or `America/Toronto`: a day read in another timezone can miss them.
- Reply cards are not left out of the winners list or the taking-off baseline: a sent reply gets stats like a post (below).

### Sending a reply (`POST /reviews/:postId/send`, session only)

Send on a reply card publishes it now as a reply to the card's `targetPostId`. Nothing is sent without that click and its confirm step. There is no API-key route for it, no schedule-later on the board; the desk's Replies page has one, SMA-84 (the post editor never opens a reply card: it could schedule the draft as a post of its own), and Approve day still leaves reply cards alone.

- **Confirm step.** `{ dryRun: true }` makes every check and returns `{ text, targetPostId, targetUrl, alreadyReplied }` without sending; the board shows it in the confirm dialog.
- **What is sent.** His edit (`approvedText`), else `plannedText`, else `originalText`, links kept. It is saved back to the draft, then in one conditional write the draft goes to `QUEUE` at the current time and the card to `scheduled`, as Approve day does at a slot. A second press, or a card dismissed or edited in between, sends nothing.
- **Checks.** A planned, edited, flagged or revising reply card whose post is a single draft. The post it answers is looked up on X (`GET /2/tweets/:id`, one call): deleted, not visible, or X unreachable is a 422 and nothing is sent.
- **Already replied.** Another reply card of the organization with the same `targetPostId` that was sent (queued or published) means he already replied there. The dry run says so (the dialog warns), and the send goes on and adds `already_replied` to the card's `flags` (returned on each reply in `GET /reviews` and `GET /public/v1/reviews`). It reads our own cards only, not X.
- **On X.** The send adds `in_reply_to_tweet_id` and `__review_reply: true` to the post's settings (the channel's `replySettings`). `XProvider.finalizePost` (and the legacy `post()` path, which goes through it) sets `reply.in_reply_to_tweet_id` and keeps the links only on a post with both. `__review_reply` is server-only: `createPost` drops it from whatever a client sends (public API, editor, `PUT /public/v1/posts/:id/settings`), so `in_reply_to_tweet_id` on any other post is ignored and the post goes out as a plain, link-stripped tweet.
- **After it publishes.** The post workflow fills `releaseURL` / `releaseId` and `PostsService.startReviewStats` starts `reviewStatsWorkflow` as for a reviewed post (same 1h, 24h, 7d wakes; Social gets the reply's `postId`, `tweetId` and `releaseUrl`). `GET /public/v1/reviews` returns `releaseURL`, `releaseId` and `publishDate` on the reply. The card stays on the board, marked Sent with a link to the tweet, its time in ET.
- No Prisma schema change.

### Reading a range of days (`GET /public/v1/reviews/range`)

Every card of up to 62 ET board days in one read, a page at a time, for Social's weekly audit. API key, read-only: nothing is written and nothing calls X (SMA-72).

- **Request.** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (ET board days, both included), optional `kind=post|reply|all` (`all` by default) and `cursor` (the previous page's `nextCursor`). Always ET (`America/Toronto`), there is no `timezone`.
- **Refusals.** A bad date (e.g. `2026-02-30`, `2026-12-1`), `from` after `to`, more than 62 days, or a cursor that isn't a `nextCursor` is a 422 with a message. An unknown `kind` is a 400, like `status` on `GET /public/v1/reviews`.
- **Response.** `{ from, to, timezone, kind, posts, replies, nextCursor }`. Each card has the same fields and values as on `GET /public/v1/reviews` for its day (same mapping), plus:
  - `boardDate` (its ET day), `plannedSlotET`, `publishDateET`;
  - `publishStatus`: `planned` (a draft), `scheduled` (queued), `published` or `error`, from the post's state;
  - `finalText`: what was (or will be) posted, his edit (`approvedText`) else the picked hook (posts) or `plannedText` (replies), as `sendReply` picks it; `edited`: he edited it on the board (`approvedText` is set);
  - posts only: `kind: "post"` and `hook: { variant, text }`, the picked hook; the others are in `variants`. Replies keep `kind: "reply"` and their target and author fields.
- **Pages.** 200 cards of both kinds per page, in date then slot order (as `GET /public/v1/reviews`, then `postId`); with `kind`, a page holds only that kind and can have fewer, even none: keep reading until `nextCursor` is `null`. The cursor is the last card's place, so a card deleted between pages doesn't shift the next one. 62 days of 3 posts and 2 replies is 2 pages, each one `PostReview` query and one batched `Post` query.
- **Left out.** Cards of posts deleted in Postiz, as on every review read (below), so there is no `deleted` publish status. The card id is `postId`, as on every review route. Medians, scores and winners are Social's.
- No Prisma schema change.

### Deleting a post in Postiz

Deleting a draft (calendar, `DELETE /public/v1/posts/:id`, or with its channel) removes its card. A deleted post that was scheduled or published keeps its card row for its stats, but every review read leaves out the cards of deleted posts, so it no longer shows in `GET /public/v1/reviews` or on `/review`.

### Stats for a published post with no card (`ingest-stats`)

`POST /public/v1/reviews/ingest-stats` also takes the id of a published post that has no review card (published before the board existed, or outside it). It gives that post a card first, then stores the snapshot as for any card (SMA-66).

- **Which posts.** `PUBLISHED`, not deleted, a whole post (not a thread reply), in the API key's organization. A draft, a queued or errored post, a thread reply, a deleted post or an unknown id gets no card and is listed in `notFound`, as before.
- **The card.** Status `scheduled`, the post's published text (as plain text) as variant A and `originalText`, `plannedSlot` = the post's `publishDate`, so it shows on the board on its ET publish day. `card` is `{"backfilled": true}`; `GET /public/v1/reviews` and `GET /reviews` return `backfilled: true` on it (`false` on every other card). Only the card row is written: the post's text, state, date and `updatedAt` stay as they are. Like any published card it can't be re-planned, moved, approved or flipped to another hook.
- **Response.** `{ updated, backfilled, notFound, posts }`: `backfilled` lists the posts of `updated` that got their card in this request. A later snapshot of the same post goes to the same card (`backfilled: []`).
- **Rules unchanged.** The metric names are checked before anything is written: an alias or unknown name is a 422 and no card is made. `verifiedImpressions` is stored only when sent. Postiz still never reads metrics or calls X.
- **Reading them.** The card's `latestStats`, `statsWindows` (1h, 24h, 7d after `publishDate`) and `statsHistory` come back from `GET /public/v1/reviews?date=<ET publish day>&timezone=America/Toronto`, with times in ET, and the board shows them. Backfilled posts with stats also count for the winners list and the taking-off baseline, like any card.
- Backfilling starts no stats wake: Social sends these snapshots itself. A wake still starts only when a release is confirmed (below), so a backfilled post whose `missing` release is connected later gets one, like a planned post. No Prisma schema change.

### Stats wake (1h, 24h, 7d after publishing)

When a post with a review card is confirmed published with a real release id, Postiz wakes Social at 1h, 24h and 7d after it published, so Social can read its public metrics and push them back with `ingest-stats`. Postiz never reads metrics, calls X, or calls `ingest-stats` itself.

- **Env** (set by hand on the running instance, never stored): `SOCIAL_STATS_WEBHOOK_URL` (any URL, tailnet included: this is not the SSRF-guarded `Webhooks` path) and `SOCIAL_STATS_WEBHOOK_SECRET`. Either unset: no wake, one log line, publishing is unaffected. `SOCIAL_STATS_WEBHOOK_TOKEN` is optional: when set, every wake also sends `Authorization: Bearer <value>` (Social's routine webhook answers 401 without it) and is still signed; unset or empty, no `Authorization` header. The value is never logged.
- **Start.** `PostsService.startReviewStats`, from `updatePost` (the confirmed publish), `updateReleaseId` (a `missing` release connected later) and `updateResolvedRelease`. It needs a card, `PUBLISHED`, and a release id that is not empty, not `missing`, and part of the release URL when there is one (so an X article saved as a draft, `https://x.com/i/articles`, is skipped; a provider whose release URL doesn't contain its id, such as Instagram's shortcode links, would be skipped too, which is fine while only X posts have cards). Thread replies have no card. A failed start is logged and never fails the publish.
- **Workflow.** `reviewStatsWorkflow`, id `review-stats_<postId>`, started once (`REJECT_DUPLICATE`: a republish or a later confirmation does not start a second run). It has no `postId` search attribute, so terminating or restarting `post_<postId>` leaves it running. Durable sleeps: a window that came due while the worker or Temporal was down goes out as soon as they are back, late, in order.
- **Request.** `POST` JSON `{ eventId, postId, reviewId, window, tweetId, releaseUrl, publishedAt, sentAt }`, `eventId` = `review-stats:<postId>:<window>` (the same on every retry), times in UTC. `publishedAt` is when the publish was confirmed; for a release connected later, the post's `updatedAt` before that update (when it was marked `PUBLISHED`, unless the post was edited since; Post has no published timestamp). Signed with Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64 HMAC-SHA256>`) by the `standardwebhooks` package: a `whsec_` key is base64 after the prefix, any other key is used as its own bytes.
- **Retries.** A non-2xx or network error is retried 5 times (2s, doubling, capped at 2 minutes), then abandoned. The next window still runs.
- **Catch-up (SMA-101).** Before it sends the 24h or 7d window, `PostsService.sendReviewStats` sends each earlier window that still has no snapshot (none captured since it was due) again: one request each, on the activity's first attempt only, so at most once more per later window. Same `eventId`. It is in the activity's code, not the workflow's, so runs already sleeping when this shipped catch up too and no workflow version is needed. When several windows are overdue at once (a release connected days later, a long outage), the earlier ones go out again before Social had time to answer; the `eventId` tells them apart from new ones.
- **Failure log.** A window given up, a failed catch-up and a failed manual wake each log one line, to alert on: `Review stats wake FAILED post=<postId> window=<1h|24h|7d> status=<HTTP status or error code> eventId=<eventId> source=<wake|catch-up|manual>`. Never the URL, the key or the token.
- **On demand.** `POST /public/v1/reviews/:postId/stats-wake?window=1h|24h|7d` (API key) sends one wake now, with no retries, for a published card (a window not due yet too, to test the webhook). It answers `{ postId, window, eventId, delivered, status, error }`: `status` is the receiver's HTTP status, or `null` with an error code in `error` when it never answered. The request itself is a 201 even when the receiver refuses; read `delivered`. 404 for a post with no card in the organization, 422 for a post that isn't published with a release id or an instance with no webhook set, 400 for a bad `window`. `publishedAt` is the post's `publishDate` here. No X call.
- **`statsDue`.** `GET /public/v1/reviews`, `/public/v1/reviews/range` and `GET /reviews` return it on every post and reply card: `{ "1h": { dueAt, dueAtET, overdue }, "24h": …, "7d": … }`. `dueAt` is `publishDate` plus the window (the wake counts from the confirmed publish, so a post that went out over 30 minutes late shows overdue until its wake is answered); `overdue` is true more than 30 minutes after that when no snapshot captured since `dueAt` was ingested (`statsUpdatedAt` is older, or null). A late snapshot clears it, but doesn't fill `statsWindows`, which keeps its own time limits: that window stays `null`, no data, never zero. `statsDue` is `null` on a card that isn't published with a real release, and on a `backfilled` card (no wake was started for it).
- **Banner.** The board and `/insights` show "Stats overdue" with the cards published in the last 14 days that have an overdue window (`GET /reviews/stats-overdue`, session only), whatever day the board is on. It reloads every 5 minutes and goes away once `ingest-stats` lands. Cards published before the wake shipped count too; a manual wake clears them once Social answers it.
- Posts published before this shipped get no wake. `ingest-stats` can still give them a card and store their stats (above).

## Posting slots (`ComposeSlotsService`)

The X growth desk posts in fixed Eastern-time slots, and one service turns a slot into a publish time and checks that the slot is free (SMA-78). It is a library service (`libraries/nestjs-libraries/src/database/prisma/compose-slots/`); the desk's `/compose` routes (below) call it.

- **Slots.** `COMPOSE_SLOTS` in `compose-slots.service.ts`, in ET (`America/New_York`): weekdays 08:30, 10:30, 12:30, 14:30, 17:00, 20:00; Saturday and Sunday 10:00, 13:00, 16:00, 20:00. They live in code, not in a settings table: Social proposes a change, and it lands as a PR to that constant.
- **`slotsForDay(date, now?)`** gives an ET day's slots in UTC, in order, leaving out the ones that have started. Slots follow the DST switches (e.g. Sun 2026-11-01 10:00 ET is 15:00 UTC, Sun 2027-03-14 10:00 ET is 14:00 UTC). A date that isn't a real `YYYY-MM-DD` is a 422.
- **`resolveSlot(date, time, now?, random?)`** gives the slot and its publish time: the slot plus 3:00 to 17:59, whole seconds, never earlier (a 1 PM slot posts around 1:07). A time that isn't one of that day's slots, or a slot that has started, is a 422.
- **`checkSlotFree(orgId, integrationId, slot, ignorePostId?)`**: one original post per channel per slot. A post on the channel publishing from the slot to 17:59 after it takes the slot; deleted posts, thread replies (a post with a parent), reply cards (`card.kind: "reply"`) and drafts written in the desk (`card.origin: "compose"`, state `DRAFT`) don't. A taken slot is a 422 `{ statusCode, message, postId, slotET, slotUTC }`, e.g. `The slot Sun Dec 13, 2026 1:00 PM ET (18:00 UTC) already has the post <id> on this channel`. `ignorePostId` leaves out the post being moved. `findPostInSlot` returns that post instead of throwing. Like plan-day's slot check, it reads before the caller writes, so two requests at the same moment could both pass.
- Not part of it: a settings UI, `Integration.postingTimes` and `/posts/find-slot`, which keep working as before. plan-day's own one-card-per-slot check is unchanged.
- **`slotsAhead(orgId, integrationId, days)`** lists the slots of `days` ET days from today (started ones left out), each with the post that takes it, in one read. **`nextFreeSlot(orgId, integrationId, { after?, ignorePostId? })`** is the first free one after `after` (now by default) within 30 days, else a 422.
- Tests: `pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/compose-slots`. No Prisma schema change.

## Write and Queue (`/compose`, SMA-79)

Session routes behind the desk's Write and Queue pages: his posts on the desk's channel (`GROWTH_DESK_INTEGRATION_ID`; unset or not a channel of the org is the research routes' 422), saved as drafts, published now or queued in the posting slots above. The API key doesn't reach them. Code: `ComposeService` (`libraries/nestjs-libraries/src/database/prisma/compose/`), `ComposeController`.

- **`GET /compose/slots?days=`**: the slots of today plus 6 days (`days` 1 to 28, 7 by default; Queue's week grid reads 28), in UTC with their ET `date` and `time`, each `free` or with the `postId` and `state` of the post in it (any post on the channel, not only desk posts).
- **`GET /compose/drafts`** and **`GET /compose/queue`**: his desk posts (`card.origin: "compose"`), drafts and queued posts still to publish, in publish order. Each has `postId`, `state`, `cardStatus`, `slot` (the nominal slot, queued only) and `slotET`, `publishDate` (jittered), `locked` (due within 2 minutes), `settings` (without `__type`) and `parts`: the thread as plain text with its `media`.
- **`POST /compose`** `{ postId?, parts: [{ text, media? }], quoteUrl?, mode, slot?, settings? }`:
  - `parts` are the thread's posts as plain text: each line becomes a paragraph (`plainTextToPostHtml`), a blank line an empty one, markup is kept as text; the result goes through the same `CreatePostDto` sanitising as the public API. `media` is per part, as `{ id, path }` from the media library.
  - `quoteUrl` is a post's link (`x.com` or `twitter.com`, `/status/<id>`); the channel's provider turns it into its settings (`quoteSettings`: `quote_tweet_id` on X). No `quoteUrl` removes a quote. A link the provider can't quote is a 422.
  - `settings` are the channel's provider settings (e.g. `who_can_reply_post`), merged over the post's.
  - `mode`: `draft` saves it; `now` publishes it after a 10 second hold (`PostsService.publishNow` with `holdSeconds`, SMA-102); `next` queues it in the next free slot; `slot` in `slot` (a slot as `/compose/slots` gives it, UTC), refused with a 422 when it isn't a slot, has started or is taken; `at` at `publishAt` (UTC), a time he typed: that exact time, no jitter, and the card's `plannedSlot` is the same time (SMA-82). A time less than 2 minutes away is a 422 (publish it now instead). It isn't checked against the slots, so it can share a slot's window with another post; a queued post saved with `at` at its own `publishDate` keeps it.
  - `postId` updates that desk post (a draft or a queued post; its thread parts keep their ids by position, removed parts are deleted). A queued post saved with `next`, or with `slot` set to its own slot, keeps its slot and publish time.
  - The order is the one desk cards need: the post is saved (`createPost`, links stripped with `STRIP_LINKS_FROM_X_POSTS` like every other save), its card written, then it is queued or published now, and its card written again. Queueing and Post now run the channel's settings, media and length checks; an empty post is refused even as a draft.
  - Each save starts or stops the post's workflow once and waits for it. A new post or a draft is saved as a draft, then queued (`changePostStatus`) or published now (`publishNow`). A queued post is saved with type `update`, which leaves its workflow alone, then moved to its new slot (`changeDate`), published now, or made a draft again (`changePostStatus`); in its own slot nothing restarts, and the sleeping workflow publishes the new text. (Saving it as a draft first would fire `createPost`'s workflow stop without waiting, which could stop the restarted run.)
- **`PUT /compose/:postId/slot`** `{ slot }` or `{ position: "next" | "top" }` moves a draft (which is then queued) or a queued post. Top takes the earliest queued slot and moves the posts before it back one slot each; a draft pushes the whole queue back, the last post going to the next free slot after it. Every slot a post moves into must be free of posts outside the move (a desk post moved in the calendar, say), else a 422 and nothing moves. Every post moved gets a new jitter and goes through `PostsService.changeDate` (a draft: `changeDate` then `changePostStatus`), which restarts its workflow to sleep until the new `publishDate`, and its card's `plannedSlot` follows.
- **`POST /compose/queue/reorder`** `{ postIds }`: the first N queued posts in a new order; they swap the slots they already hold (new jitters, restarted workflows). `postIds` must be exactly the ids of the queue's first N posts, else nothing moves and it is a 422 "The queue changed…" with the current `queue`.
- **`POST /compose/:postId/unschedule`**: a queued post goes back to a draft (its workflow stops) and its card to `planned`; its slot is free again.
- **`GET /compose/publishing`** (SMA-102): the desk posts going out: `status` `queued` (in the hold), `sending`, `posted` (last hour) or `failed` (last 2 days), with `undo`, `releaseURL` and the provider's `error` message.
- **`POST /compose/:postId/undo`** (SMA-102): takes a post back to a draft until 1 second before its send, else a 409. `PostsRepository.cancelHold` decides it with the post's row locked, then the workflow is ended by its id. `PostActivity.postSocialBody` locks the same row right before every publish (`claimSend`) and never sends a draft, so an Undo holds even when the workflow couldn't be ended (the post then shows as failed, not sent).
- **`DELETE /compose/:postId`**: drafts only, with their thread and card. A queued post is unscheduled first. Desk posts are found by their card's `"origin":"compose"`.
- **The 2-minute lock.** A queued post due within 2 minutes is being published: moving, editing, unscheduling it, or a reorder that moves it, is a 422. Top leaves it, and a post whose slot has started, where it is, and shifts the queue after it; Top of a post whose slot has started is a 422, like a reorder that moves it.
- Several posts move one after the other, not in one transaction; the move into a new slot goes first, and a failure halfway leaves the posts already moved where they went. Like `checkSlotFree`, a check reads before the writes, so two requests at the same moment could both pass it.
- Providers: `quoteSettings?(url?)` on `SocialProvider`, implemented by X; a provider without it can't quote from the desk.
- Tests: `pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/compose`. No Prisma schema change.

## Replies from the desk (`/replies`, SMA-84)

Session routes behind the desk's Replies page; the API key can't send, schedule or cancel a reply. Code: `DeskRepliesService` (`libraries/nestjs-libraries/src/database/prisma/desk-replies/`), on `GrowthDeskService` (the items) and `ReviewsService` (the send).

- **`GET /replies?date=`**: the day's `kind: reply` research items, each with `postedAt` (read from the X post id by the provider's `postedAt`, else from `ageMinutes`) and `reply`: `{ postId, text, state, publishDate, releaseURL }` or `null`.
  After them, the day's `kind: post` ideas he answered from Research (SMA-103), with `threadUrl`, `targetPostId` and `pointer` read from `sourceUrl`, `sourcePostId` and `topic`.
- **Post ideas (SMA-103).** Send, cancel and reopen take a `kind: post` item too. Send is a 422 unless its link is a post on the channel's platform with the id `sourcePostId` (the provider's `quoteSettings`). Once its reply is queued or published, the session's `PATCH /research/:id` is a 409, so an old Research or Write tab can't unlink it.
- **`GET /replies/:id/post`**: `{ post }`, the post the thread starts from (`SourcePost`: `id`, `text`, `truncated`, `createdAt`, `likes`, `replies`, `author`, `media`), or `null` when it can't be shown. From `SourcePostsService.getSourcePost(orgId, integrationId, postId)` (`database/prisma/source-posts/`, SMA-104), for any desk page that shows someone else's post:
  - It asks the channel's platform (`sourcePost?` on `SocialProvider`). X: the public syndication endpoint behind its embeds (`cdn.syndication.twimg.com/tweet-result`, token computed as in react-tweet). Free, no API key or channel token; undocumented, so it can change or stop.
  - A long post comes cut at about 280 characters, with `truncated: true`: the endpoint doesn't give the rest.
  - Redis keeps a post for 24 hours and a deleted or hidden one for 1 hour; the database never holds it. A failed read isn't kept. A page waits 5 seconds at most.
- **`POST /replies/:id/send`** `{ text, mode: "now" | "later", slot?, dryRun? }`. `dryRun` makes the checks, writes nothing and returns `text`, `slot`, `alreadyReplied` and `oldThreadHours`. Each call makes one `GET /2/tweets/:id`.
  - **Once.** The item goes from `new` to `used` in one conditional write before anything else is written; a second press is a 409. Then the draft and its `kind: reply` card are created, the item gets its `usedPostId`, and `sendReply` (above) makes its checks and queues the post. Text is kept as typed, links and markup included.
  - **Refused.** A deleted or hidden thread, X unreachable, or a reply over the channel's length is a 422: the draft and card are removed and the item is `new` again. When the removal fails because the reply may already be queued, the item stays `used`, so it can't go out twice.
  - **Later** uses the next slot (`ComposeSlotsService.nextSlot`) plus its jitter, whether or not an original post is in it: a reply takes no slot. `slot` is the one the dry run gave; once it isn't the next slot any more, a 422 asks to confirm again.
- **`POST /replies/:id/cancel`**: a scheduled reply, until 2 minutes before it goes out. Its post and card are removed, its workflow stops, the item is `new` again and the text is returned.
- **`PATCH /replies/:id`** `{ status: "dismissed" | "new" }`: dismisses an open thread, or opens a dismissed or failed one again. A thread whose reply is queued, published or being sent is a 409. Every change of an item here is a conditional write on the item as it was read.
- **At publish time** the post carries its reply target: if the thread is gone by then X refuses it and the post fails. It is never posted on its own. A post that was sent or scheduled as a reply can't be saved over in the calendar's editor, the public API or `PUT /public/v1/posts/:id/settings` (400, `guardSentReply` in `PostsService.createPost`), because that save would drop the target.
- **The card** is like a `plan-replies` card, with his text as `plannedText` and `originalText`, an empty `targetText`, and the ET day it goes out as its day. So it is in `/public/v1/reviews/range` with `kind: "reply"` and gets the stats wakes. Its `origin` is `null`: `compose` would put it in Queue.
- Tests: `pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/desk-replies`. No Prisma schema change.

## Desk (new UI, SMA-76)

A calm, writing-first frontend beside the classic one, in the same Next app, on the same origin and session. Design: the Paper file "Postiz desk" (Screens and Foundations pages). Light mode only for now; the dark artboards are marked "later".

- **Where.** The route group `apps/frontend/src/app/(app)/(desk)/` with its own layout, and the component tree `apps/frontend/src/components/desk/`. Almost all new files, to keep upstream merges cheap.
- **Pages.** `/write`, `/queue`, `/ideas`, `/research`, `/replies`, `/weekly`, `/library` (Media: `/media` is the classic media page) and `/insights`. Settings links to the classic `/settings`, and "Classic Postiz" to `/launches`. Signed-out visitors are sent to `/auth` by the existing proxy.
- **Tokens.** `app/desk.scss`, all under the `.desk` root class, so no rule reaches a classic page. Tailwind's `desk-*` colours map to its variables (`tailwind.config.cjs` is the only shared config touched). The values match the Paper tokens.
- **Shell.** `DeskShell`: the rail (collapsible with `[`), focus mode (⌘.), the ⌘K palette and the `?` sheet. A page renders `DeskPage` with `title`, `actions`, an optional right `panel` (`]` hides it) and optional `rail` content under the account row.
- **Shortcuts.** `useDeskShortcut(keys, handler, { description, group, scope, allowInInputs })`, on `react-hotkeys-hook`. Scopes are `global` (always on), `editor` and `list` (turned on with `useDeskShortcutScope`). Shortcuts never fire while typing unless `allowInInputs`, and never while a `DeskDialog` is open (every one counts itself open): plain keys such as Esc then reach the dialog, so Esc closes the topmost one. Every mounted shortcut with a description is listed in the `?` sheet, in three columns by `group` (Global: `navigate` and `actions`; Editor; Lists), as in Paper. `g` then a letter goes to a page.
- **Dialogs.** `DeskDialog` focuses the element marked `data-desk-autofocus` on open (the palette's input, a search field), else its body (SMA-97).
- **Components.** `components/desk/ui/`. The development-only gallery is at `/desk-kit`.
- **Write (SMA-82).** `/write`, the writing-first editor (Paper "Write — thread, quote, image" and "Write — schedule dialog, browse queue"). Code: `components/desk/write/`.
  - One box per post of the thread, each with its 280 ring (24 fewer on the first post when it quotes, as `XProvider.maxLength` counts the quote link), up to 4 images with alt text (stored on the post's media; the X provider doesn't send alt text to X yet), and a quote link on the first post. ⌘↵ in a box adds a post after it; the grip drags a post, ⌥↑ ⌥↓ move it; Backspace in an empty post removes it.
  - Autosave: a moment after he stops typing, through `POST /compose` (`mode: draft`; a queued post with `mode: next`, which keeps its slot). The draft's id goes in the URL (`/write?draft=<postId>`), so a reload reopens it. Empty posts of a thread are left out of the save.
  - Links: on a channel that strips them (`stripLinks` from `/integrations/list`, i.e. `STRIP_LINKS_FROM_X_POSTS`), a post with a link shows which links are removed; the save strips them, as every save does. The side preview shows the text after stripping.
  - The rail lists his Drafts and Scheduled posts (`GET /compose/drafts`, `/compose/queue`); N (or New draft) starts a new one.
  - Actions: Schedule opens the Schedule dialog (`S`): a typed time in ET ("tomorrow at 9am", "in 3 hours", "fri 5pm"; `mode: at`), Next slot, Browse queue (the week's slots from `/compose/slots`, "Schedule here" on free ones), Best time (shown disabled until Insights computes a best hour, SMA-89; the dialog's `bestTime` prop is where it plugs in), and the channel row with X's reply setting (`who_can_reply_post`: Everyone, Following, Mentioned). The arrow next to Schedule, ⌘↵ outside the editor or ⌘⌥↵ anywhere queue it in the next free slot; the toast says e.g. "1 PM slot · posts ≈1:07". Publish (⌘⇧↵) sends it now, see below. ⌘S saves the draft (a queued post goes back to the drafts).
  - `/write?research=<id>` shows the research item in the side panel and prefills only the quote link (its source post), never text; the first save marks the item `used` with `usedPostId` (`PATCH /research/:id`). `&quote=0` (Research's "Write about it") leaves the quote link out. `/write?media=<id>` (Media's "Use in new post") attaches that file to the first post.
  - The channel is the desk's (`GROWTH_DESK_INTEGRATION_ID`, @viper_fx); X articles, AI text and hook variants stay in the classic editor.
  - `/write?slot=<UTC slot>` (Queue's "Write for this slot"): a note names the slot, and Add to queue (the arrow, ⌘⌥↵) queues the post in it while it is free; once it is taken or has passed, the note says so and Add to queue uses the next free slot. The side panel ends with an Up next strip: the next three queued posts, each opening in Write, and a link to Queue.
  - Publish (⌘⇧↵, SMA-102) has no confirm and no modal: the editor clears at once and a toast follows the post on every desk page (`desk.write.publishing.tsx`): Queued with Undo, Sending, Posted with View on X, or Failed. Undo first saves what is in the editor, then opens the post again. Queue lists the same posts under Publishing, live; Retry on a failed one asks to check X first, and isn't offered when part of it is already on X.
- **Queue (SMA-83).** `/queue`, what's queued without a calendar (Paper "Queue — Up next" and "Queue — Week grid"). Code: `components/desk/queue/`. It reads `/compose/slots?days=28` and `/compose/queue`, and every action goes through SMA-79's routes; after each one every `/compose` read reloads in place (`useComposeRefresh`) and the selection stays on the post.
  - **Up next** (default): the days from today to the last queued post's day (at least today and tomorrow; Show more days adds three), one row per slot: his posts at their real, jittered time with `slot h:mm` (or "exact time" for a typed time), the first line, a media count and a thread badge; free slots faint and dashed with "Write for this slot" (`/write?slot=`); a slot held by a post from Classic says so. A banner shows the next post and how soon it goes out.
  - **Actions** (each row's ⋯ menu, and keys in the `list` scope): `j`/`k` move through the rows, `t` Move to top (`position: top`), `n` Next free slot (`position: next`), `m` Move to a slot (a dialog of the free slots of the next 7 days with slots), `u` Unschedule (with Undo, which puts it back in its slot), ↵ Open in Write (on a free slot, Write for this slot). On Queue, the shell's `n` (New draft) is off in Up next, where `n` is Next free slot.
  - **Drag:** the rail lists Drafts and Scheduled, and a post dragged from it onto a free slot is queued there (`PUT /compose/:id/slot`). A queued post dragged onto a free slot moves there; dragged onto another queued post, it takes that post's place in the queue order (`POST /compose/queue/reorder` with the first N ids). When the queue changed since it was read (another tab, the calendar), the reorder is refused with the API's 422 and nothing moves; a prompt says so, with Refresh.
  - **Week** (`/queue?view=week`): Sunday to Saturday in ET, the Today pill, the America/Toronto chip and a `< Today >` pager over four weeks. Each slot is a dashed placeholder (click: Write for this slot); his posts show a one-line preview and their jittered time. Drag from the rail onto a slot, or between slots. The footer counts the week's filled slots.
  - No team or channel UI: one account, the desk's channel. Multi-channel queues and a calendar are out of scope.
- **Ideas (SMA-106, SMA-107, SMA-111).** `/ideas` and `/ideas/<id>` (Paper page "Ideas board"). Code: `components/desk/ideas/`, on the `/ideas` routes below.
  - **Board:** four columns, drag between and inside them (on the idea's page, the column menu does the same from the keyboard), search (`/`), delete with Undo. `n` is New idea here: one text box, whose first line becomes the title. Closing it keeps the text.
  - **Idea:** title and text save by themselves. Labels, and up to 4 images through the same picker and upload as Write.
  - **Notes:** Gather notes takes optional guidance and can be run again; each run adds its own group, newest first, under one small line (press it to read long guidance) with Remove all, which asks first and has no Undo (SMA-119). While a request is open both pages look for the answer every 10 seconds. After 15 minutes: "No answer yet", with Try again.
  - **Variations (SMA-112, SMA-114, SMA-120).** Choose a template, with an optional line of direction, then `/ideas/<id>/variations?view=single|series|thread` shows the newest answer of each kind. The switcher has only the kinds with variations and the one being written, and is hidden when there is one; a `view` with nothing in it opens one that has something. Once he made a post from a variation, its card shows his text and the post's state. Schedule opens Write's dialog and queues the draft as it is saved at that moment. A series plans one post a day from tomorrow, in the free slot nearest to 2:30 PM ET; "Schedule N edited" queues the edited ones there.
  - **In Write (SMA-113).** `/write?idea=<id>&variation=<id>` fills in the variation's words and the idea's images (the first day's only, in a series): the one place Write prefills text. Nothing is saved until he changes something. Schedule and Publish stay off while the words are still the variation's (the edit rule, under Ideas below).
- **Generate in the image picker (SMA-86).** `DeskMediaPicker`'s first tab, in Write and on an idea (Paper "Write — image picker: Generate" and "Ideas / Idea detail: add image"). Code: `desk.media.generate.tsx`, `DeskImagesService`. The desk never calls `/media/generate-image` or Postiz's OpenAI code.
  - **Context.** The page that opens the picker passes it in (`generate`), and the tab shows what is sent. Write: the post the image goes on, the rest of its thread, the quoted post's text (`SourcePostsService`; left out, with a note, when it can't be read) and, for a draft started from a variation, its idea and ticked notes. An idea: its text and ticked notes, never their sources. The typed prompt is added to the context.
  - **Routes** (session only): `GET /desk-images` `{ enabled }`; `POST /desk-images` `{ context: [{ kind, text }], prompt? }` starts 3 images and returns `{ id }`; `GET /desk-images/:id` `{ total, images, failed, done }`, read every 2 seconds; `GET /desk-images/quote/:postId`; `GET /ideas/post/:postId`, the idea a post was started from.
  - A run goes on after the request, because nginx ends one at 60 seconds. Its results are in Redis for an hour. Each image has 4 minutes; one failing leaves the others, and a restart of the backend loses the ones being drawn. Closing the picker doesn't stop a run.
  - Images are saved to the library with no original name, which is what tags them Generated.
  - **Env** (set by hand on the running instance): `MAGPIE_IMAGE_URL`, `MAGPIE_IMAGE_KEY` and the optional `MAGPIE_IMAGE_MODEL` (`codex/gpt-image-2`). Unset URL, or a model that isn't `codex/` or `grok/`: Generate is hidden. The URL must be a magpie the container can reach, with a gateway key. It is the server `postiz-drafts.generate` uses.
  - Tests: `pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/desk-images`. No Prisma schema change.
- **Research (SMA-87).** `/research?date=` (an ET day, today by default), Social's post ideas as a calm list (Paper "Research"; its search, topics, Save and Sources aren't built). Code: `components/desk/research/`. It only calls Postiz's own routes, shows no post text, and X is asked only when he sends a reply.
  - Each idea: source, author and followers, the multiple over the author's median when Social sent one, the topic, the metrics, why it fits, his material, the format, and the suggested type and slot (a slot without an offset is ET). The suggested slot is only shown; Write doesn't take it over.
  - Keys: `j`/`k`, `w` Write about it (`/write?research=<id>&quote=0`), `q` Quote it (`/write?research=<id>`), `r` Reply, `x` Dismiss (with Undo). `g w`, `g q` and `g r` still go to their pages. Opening Write changes nothing; the first save marks the idea used.
  - **Reply (SMA-103)**, on an idea whose source is an X post (`sourceUrl` is the link of `sourcePostId`), opens the Replies composer on the card (`desk.reply.composer.tsx`, `desk.reply.box.tsx`): the author, the topic and the link, an empty box, then Send now or Later with the same confirm. It uses `POST /replies/:id/send`. `DeskResearchReply` has a `snippet` prop for the post's text, to be filled from SMA-104's lookup. The idea is then used, shows where the reply is, and links to it on Replies under the idea's day. `?reply=<id>` opens the box.
  - Used ideas link to their post: on X once published, else the draft or queued post in Write. Dismissed ones have Restore.
  - An empty day shows Social's next push, 10:45 PM ET (`PUSH_HOUR`, `PUSH_MINUTE` in `desk.research.tsx`).
- **Insights (SMA-89).** `/insights`, how his posts and replies did (Paper "Insights"), from the stats Social ingested. Nothing on it calls X. The classic `/analytics`, linked at the top as Account charts, stays and does read X. Code: `components/desk/insights/`, `InsightsService` (`libraries/nestjs-libraries/src/database/prisma/insights/`).
  - **`GET /insights?from=&to=`** (session only): ET board days, both included, at most 62, with `/range`'s 422s. It reads its cards through `ReviewsService.getReviewsRange`, so its numbers are `/range`'s for the same days, limited to published cards on the desk's channel. Like `/range`, a card counts on its board day: a reply planned Thursday and sent Friday is Thursday's. A published post with no card yet isn't counted.
  - A metric that wasn't ingested is `null` (a dash), never 0. Engagements are likes, replies, reposts, quotes and bookmarks. Each change is against the same number of days just before the range.
  - **Median:** the median latest public impressions of the 30 days ending with the range, originals and replies apart. Each row shows its multiple of its own kind's median.
  - **Best hour:** the ET publish hour whose originals averaged the most engagements in the range. It isn't wired to Write's Best time yet.
  - **Posting streak:** ET days in a row with any published post on the channel, replies included. The rail's streak is the classic one (rolling 24 hours, every channel), so the two can differ.
  - **Verified followers and Verified progress** (toward 500K) are the figures entered on Weekly, the one with the newest `verifiedAsOf`. The two figures of a week share that date, so saving an old week again makes its figures the newest.
  - **Slots by weekday:** average impressions per original, by its planned time's nearest posting slot that day.
  - Tests: `pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/insights`. No Prisma schema change.
- **Weekly (SMA-88).** `/weekly?week=<Monday>`, Social's review of a week and his verified progress. Code: `components/desk/weekly/`. Without `week`, the newest week with a review; any other day opens its week.
  - **Verified box:** verified impressions and followers he types in from X's creator dashboard, with an "as of" date. X's figure is a rolling window: the bars toward 500,000 and 500 show the latest snapshot, and weeks are never added up. The trend shows every snapshot. An entry is saved on the week of its "as of" day, whichever week is open. A week holds one snapshot, so a second entry in a week replaces the first (the box says so); clearing both figures removes it.
  - **Review:** the sections of Social's payload (names under Weekly reviews below). One that is missing or of another shape is hidden, as is a table column no post has a value for. Posts link to X by their `url`, else by tweet id, so posts made in the X app link too. Charts are native SVG.
- **Replies (SMA-84).** `/replies?date=` (an ET day, today by default), the threads Social pointed at, answered in his own words (Paper "Replies"). Code: `components/desk/replies/`, on the `/replies` routes below.
  - Each thread shows its link, author and followers, replies and age, the pointer, why it fits, and, when selected, an empty box with the 280 ring. Nothing is drafted.
  - An open thread shows its post (`PostEmbed`, `components/desk/ui/post.embed.tsx`, SMA-104): author, time, the text cut at 6 lines with Show more, image thumbnails, likes and replies. A long post ends with a link to the rest on X. When the backend can't read it, a card with the link shows, replaced by X's official embed (`widgets.js`, light, loaded only then) if that one loads.
  - Send now and Later both ask first (a dry run, then the confirm dialog with the exact text). Later warns when the thread will be over 6 hours old by the slot. Both warn when he already replied to that post.
  - Open holds new threads and replies that failed (Try again); Done holds sent ones with their link, scheduled ones (Cancel reply puts the text back in the box; schedule it again to move it) and dismissed ones (Reopen).
  - Ideas answered from Research (SMA-103) are listed too. Cancel reply and Try again put the idea back in Research, with the text in its box. `?tab=done&item=<id>` opens one thread.
  - Keys: `j`/`k`, `r` reply, ⌘↵ send, Esc leaves the box, `l` later, `x` dismiss (with Undo).
- **Settings (SMA-81).** `/write/settings` (`/settings` is classic's), from the rail's Settings link or ⌘K. It shows:
  - every channel with its status (Connected, Disconnected, Setup not finished, Disabled), with Reconnect;
  - a Connect a channel dialog;
  - the theme (Light; dark comes later);
  - shortcut help;
  - links to the classic Settings, Media, Analytics, Review history and the classic editor (Articles).

  Connect and Reconnect call the classic `GET /integrations/social/:identifier` (`refresh` = the channel's `internalId` to reconnect) with `redirectUrl` = `/write/settings`. The OAuth callback page is unchanged and sends the user back there with `?added=…&msg=…`, which the page shows as a toast.

  Providers that need an instance URL, custom fields, web3 or the browser extension connect and reconnect in Classic, because the desk doesn't mount the classic modals. So do channels still between steps.

## Growth desk API (`/public/v1/research`, `/public/v1/weekly-reviews`)

Storage and routes for the X growth desk: research items Social pushes for an ET day (post ideas and reply pointers) and the weekly reviews with the verified figures Tharshan enters (SMA-75). Two tables, `ResearchItem` and `WeeklyReview`; nothing else in the schema changed.

### The channel (`GROWTH_DESK_INTEGRATION_ID`)

- Every route works for one channel: the integration id in `GROWTH_DESK_INTEGRATION_ID` (@viper_fx), set by hand on the running instance. Unset, or not a channel of the API key's organization: every route is a 422 that says so.
- A request may name the channel (`integrationId` on an item, the weekly body or the query); any other id (e.g. @hirecrew_app's) is refused. Left out, it is the desk's channel.

### Checks

- A request is checked in full before anything is written: every problem of every item comes back in one 422 (`message`: `items[2]: whyFits must be ...`, `errors`: `{ index, message }`), as `plan-day` does.
- Unknown fields are refused (`mood is not a post field`), never dropped. Text fields (`text`, `content`, `body`, `draft`, `postText`, `sourceText`, `targetText`, `threadText`, `replyText`, `hook`, `variants`) are refused with their own message: research holds pointers, never the text of a post or a draft.
- Sizes: at most 50 items a push, each field bounded (below), an item's stored payload at most 8000 characters of JSON, `metrics` at most 20 names of whole counts. A weekly payload is at most 64000 characters of JSON.

### Research items

- **Push** `POST /public/v1/research`: the body is an array of items. Every item has `kind` (`post` or `reply`) and `date` (its ET day, `YYYY-MM-DD`, today or later), optional `integrationId`.
  - **post**: `topic` (200), `sourceUrl` (URL, 2000), `sourcePostId`, `authorHandle` (no @), `whyFits` (500); optional `authorFollowers`, `metrics` (`{ name: count }`), `medianMultiple`, `formatShape` (100), `material` (1000), `suggestedType` (e.g. `build_log`), `suggestedSlot` (ISO 8601 date and time).
  - **reply**: `threadUrl` (URL, 2000), `targetPostId`, `authorHandle`, `whyFits` (500), `pointer` (500, the angle of a reply, never the reply); optional `authorFollowers`, `replyCount`, `ageMinutes`.
- **Idempotent.** An item is known by its organization, kind, source post (`targetPostId` for a reply) and ET day, a unique index. Pushing it again updates it while it is `new` (`result: updated`, or `unchanged` when nothing differs, its row untouched); a `used` or `dismissed` item is left as it is and listed in `skipped` with its status. The same request twice gives the same rows. The same item twice in one request is refused.
- **Caps.** An ET day holds at most 15 post items and 8 reply items, every status counted. The count and the writes run in one serializable transaction: a push that would pass a cap is a 422 and writes nothing, and two pushes at the same moment can't both pass it (the loser is retried, then refused). A concurrent duplicate is blocked by the index the same way and ends as one row.
- **Response** `{ items: [{ result, id, kind, date, integrationId, status, usedPostId, ...fields, createdAt, updatedAt }], skipped: [{ index, id, kind, date, sourcePostId, status, reason }] }`.
- **Read** `GET /public/v1/research?date=&kind=&status=&cursor=`: newest day first, then newest first in a day, 100 a page; keep reading until `nextCursor` is `null`. `GET /public/v1/research/:id` reads one; every route returns an item in the same shape.
- **Change** `PATCH /public/v1/research/:id`: only while the item is `new`. Once he has used or dismissed it on the desk, the API key can't change it (not even back to `new`); only the session route can. It takes `status` (`new`, `used`, `dismissed`), `usedPostId` (with `used`, a post of the organization; `used` without one is allowed, for an idea used outside Postiz) and any of its kind's fields (`null` clears an optional one; the item is checked again in full, except that its day may have passed). `kind`, `date`, `integrationId` and the source post can't change: push a new item. The write is conditional on the item as it was read; a change in between is a 409.
- **Delete** `DELETE /public/v1/research/:id`: only while the item is `new`; a used or dismissed item stays as a record (422).

### Weekly reviews

- **Push** `PUT /public/v1/weekly-reviews/:weekStart`: `{ payload: { ... }, integrationId? }`. `weekStart` is the week's ET Monday, `YYYY-MM-DD`. One row per organization, channel and week: a push creates it or replaces its `payload`, and writes nothing else. `verifiedImpressions`, `verifiedFollowers` and `verifiedAsOf` in the body are refused, so a push never sets or clears them.
- **Read** `GET /public/v1/weekly-reviews/:weekStart`: `{ id, weekStart, integrationId, payload, verifiedImpressions, verifiedFollowers, verifiedAsOf, createdAt, updatedAt }`, so Social can track its pace toward 500K with the verified figures; 404 when the week has no row. It also has `verifiedSnapshots`: `[{ weekStart, verifiedImpressions, verifiedFollowers, verifiedAsOf }]`, every week's entry, oldest first, whichever week is read (SMA-88, approved by Tharshan 2026-12-06). The figures are a rolling window: compare snapshots, never add them up.
- **Payload sections the Weekly page shows** (all optional; the API still takes any JSON object):
  - `totals` `{ originalAndQuotePosts, publicImpressions, averagePublicImpressions }`, `medianImpressions30d` (a number: his 30-day median), `capturedAtET`, and the notes `impressionsNote`, `scope`, `source`.
  - `posts`: `[{ id, url, createdAt, slotET, summary, publicImpressions, topic, type (else kind), hookShape, length, media, trend, medianMultiple, weightedScore, note }]`. `id` is the tweet id, as a string. Without `medianMultiple` the page divides by `medianImpressions30d`.
  - `top` and `bottom`: up to 3 `{ id, reason }` each, `id` being one of `posts`. Without them, `bestPost` and `worstPost`.
  - `patterns` (`{ pattern, evidence }`), `hookIdeas` (5, `{ hook, why }`), `proposedChanges` (3, `{ change, why }`), `lastWeekChanges` (3, `{ change, result }`), `learnings` (`{ title, status }`): lists of these objects or of plain text.
  - `repliesLine`: one line on replies.

### Session routes (the desk pages)

Signed in with a Postiz session; the API key doesn't reach them.

- `GET /research?date=&kind=&status=&cursor=` and `GET /research/:id`: the Research (`kind=post`) and Replies (`kind=reply`) pages, the same shape as the API.
- `PATCH /research/:id` `{ status, usedPostId? }`: his decision, used (with the post it became), dismissed, or back to new, on an item in any status (the API key can't reopen one). A status that isn't one of the three is a 400.
- `GET /weekly-reviews`: `{ latestReview, verifiedSnapshots }`, the newest week with a payload and every snapshot, so a week without a row still shows progress.
- `GET /weekly-reviews/:weekStart`: the Weekly page, the same shape as the API.
- `PUT /weekly-reviews/:weekStart/verified` `{ verifiedImpressions?, verifiedFollowers?, verifiedAsOf? }`: the verified box. Writes only these fields (at least one of the two; one left out is kept, `null` clears it; `verifiedAsOf` is now by default, not in the future), creating the week's row if Social hasn't pushed it yet, and never touches `payload`.

### Deploying it

This is a schema change (two new tables, their indexes and foreign keys to `Organization` and `Integration`; no existing table changes): `deploy.sh` needs `--allow-schema-change`, which needs Tharshan's OK. Set `GROWTH_DESK_INTEGRATION_ID` to @viper_fx's integration id on the instance.

## Ideas (`/ideas`, `/public/v1/ideas`, SMA-105)

Storage and routes for the Ideas board: ideas he jots down, notes gathered for them, and variations to start a post from. Three tables, `Idea`, `IdeaNote` and `IdeaVariation`, all for the desk's channel (`GROWTH_DESK_INTEGRATION_ID`; unset is the research routes' 422). Code: `IdeasService` (`libraries/nestjs-libraries/src/database/prisma/ideas/`).

Only his session writes an idea. The API key (Social) reads ideas and answers the request he made on one. **No route here creates, queues or publishes a post.**

### Session routes

- `GET /ideas` (every idea, in column order, with `noteCount` and `variationCount`), `GET /ideas/:id` (with `notes`, newest run first, and `variations`).
- `POST /ideas` `{ text, status? }`: the first line is the title, the rest the body. It goes on top of its column (`unassigned`, `todo`, `in_progress`, `done`).
- `PATCH /ideas/:id` `{ title?, body?, labels?, media? }`; `PUT /ideas/:id/move` `{ status, beforeId? }` (above `beforeId`, else last; a `beforeId` no longer in that column is a 409); `DELETE /ideas/:id` (kept, with `deletedAt`) and `POST /ideas/:id/restore`.
- `POST /ideas/:id/notes` `{ text }` (his own note), `PATCH /ideas/:id/notes/:noteId` `{ included }` (ticked notes go into variations and images), `DELETE /ideas/:id/notes/:noteId`. `DELETE /ideas/:id/notes?requestId=` (SMA-119) deletes one run's notes for good; the request keeps its status, so a repeated push doesn't bring them back.
- **Gather notes:** `POST /ideas/:id/notes-request` `{ guidance? }`, `DELETE` cancels it. One run at a time (409); after 15 minutes with no answer (`IDEA_NO_ANSWER_MINUTES`) it can be sent again, which replaces the old run. Each run's notes are added, with its `guidance`, and replace nothing.
- **Variations:** `POST /ideas/:id/variations-request` `{ template, direction? }`, `DELETE` cancels it. Same rules.

### Posts made from variations (SMA-113)

- `POST /compose` takes `variationId`, the variation the post was started from. The first save links them (`IdeaVariation.usedPostId`) and moves the idea to In progress; it moves to Done once every post made from it is published (a thread, with its last part), from the `updatePost` activity. Neither can fail a save or a publish.
- **The edit rule.** `POST /compose` with any mode but `draft`, and `PUT /compose/:postId/slot` on a draft, are a 422 while the post has the variation's words. Spacing, links and where a thread splits don't count as a change (`sameWords` in `strip.links.ts`). It covers the desk's routes; the classic editor and the public API's schedule routes don't check it.
- A variation has one open post at a time: starting a second one is a 409 while the first is a draft or queued.
- **What Social reads.** On every variation, `post` is `null` or `{ id, state, publishDate, releaseURL, parts, edited }`: his text as it is now, drafts included, so Social learns from his edits (in the plan approved 2026-12-06). `GET /ideas` has `postStates`.

### Wake (SMA-108)

Asking for notes or variations starts `ideaWakeWorkflow` (id `idea-wake_<requestId>`), which POSTs `{ eventId, type, ideaId, requestId, sentAt }` to Social: ids only, Social reads the idea itself. `type` is `idea.notes_requested` or `idea.variations_requested`; `eventId` is `<type>:<requestId>`, the same on every retry.

- **Env** (set by hand on the running instance): `SOCIAL_DESK_WEBHOOK_URL`, `SOCIAL_DESK_WEBHOOK_SECRET`, and the optional `SOCIAL_DESK_WEBHOOK_TOKEN`. They work as the stats wake's, and are separate from them. Unset: nothing is sent and the button still works; Social finds the request with `GET /public/v1/ideas?open=`.
- **Retries:** 5, as the stats wake, then one line to alert on: `Idea wake FAILED idea=<id> status=<HTTP status or error code> eventId=<eventId>`. A request answered, cancelled or replaced by then is skipped.

### API key routes (Social)

- `GET /public/v1/ideas?open=notes|variations` and `GET /public/v1/ideas/:id`, the same shape as the session's. `notesRequest` and `variationsRequest` hold the request: `{ id, status, guidance | template + direction, message, requestedAt }`.
- `POST /public/v1/ideas/:id/notes` `{ requestId, notes: [{ text, kind?, sourceLabel, sourceUrl?, asOf? }], message? }`: at most 12 notes.
- `POST /public/v1/ideas/:id/variations` `{ requestId, variations: [{ angle, parts, outline?, caution? }], message? }`, in the shape the template asks for (`IDEA_TEMPLATES` in `dtos/ideas/ideas.dto.ts`): 1 to 4 single posts, a series of 3 to 5 days (one post each, in order), or 1 to 3 threads of 3 to 6 posts. `outline` is for `hook_article` only.
- An empty answer needs a `message`, shown on the idea. The same push again writes nothing (`result: "unchanged"`); a request he cancelled or sent again is a 422.

### Deploying it

This is a schema change (three new tables; no existing table's columns change): `deploy.sh` needs `--allow-schema-change`. **Once an idea is stored, a release from before these tables won't start:** its `prisma db push` refuses to drop tables that hold rows (tested; nothing is lost). So the tables ship in their own release, and a rollback goes no further back than that one.
