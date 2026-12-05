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
- The whole request is checked before anything is written. The response is `{ posts, removed: [{ postId, plannedSlot }], skipped: [{ postId, status, state, plannedSlot, reason }] }`, plus `replaceDay` and `timezone` when replacing a day. Nothing is approved, scheduled or published.

### Deleting a post in Postiz

Deleting a draft (calendar, `DELETE /public/v1/posts/:id`, or with its channel) removes its card. A deleted post that was scheduled or published keeps its card row for its stats, but every review read leaves out the cards of deleted posts, so it no longer shows in `GET /public/v1/reviews` or on `/review`.
