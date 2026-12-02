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
