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

The deploy config (compose file, `.env`, nginx fix) lives in `~/Projects/postiz`, a separate private repo. It runs the image this repo builds:

```sh
cd ~/Projects/postiz-app
./smallcloud/build.sh                 # tags smallcloud/postiz-app:<version> and :current
cd ~/Projects/postiz
docker compose up -d postiz           # recreates only the app container
```

Back up first (`~/Projects/postiz/backups/`): `pg_dump -Fc` of `postiz-db-local`, and the `postiz-uploads` volume.

## Releases

Tag each deployed commit `vX.Y.Z-smallcloud.N` (upstream version, our build number), then build: the image gets that tag.

## Local uploads

With `STORAGE_PROVIDER=local`, publishing reads our own uploads from disk (`localMediaFile()` in `libraries/nestjs-libraries/src/upload/local.media.file.ts`, used by `updateMedia`) instead of fetching `FRONTEND_URL`, which the SSRF guard blocks on a private host. This replaced the Postgres triggers and the `/uploads/uploads` symlink we used before the fork. `getImageDimensions` (Dribbble, TikTok, Pinterest, Tumblr) still fetches over HTTP; fix it the same way if we add one of those channels.
