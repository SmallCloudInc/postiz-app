# SmallCloud fork of Postiz

This is SmallCloudInc's fork of [gitroomhq/postiz-app](https://github.com/gitroomhq/postiz-app) (AGPL-3.0). It runs our self-hosted Postiz on forge.

## Branches

- `smallcloud` (default): our code. Upstream release plus our changes. Deployed from here.
- `main`: a plain mirror of upstream `main`. Never commit to it.

Our changes go in as PRs to `smallcloud`, one per change, so each can be dropped or sent upstream on its own.

## Taking an upstream release

```sh
git fetch upstream --tags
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

## Database customizations that live outside the code

Postgres triggers `post_local_media_paths` (on `"Post"`) and `media_local_media_paths` (on `"Media"`) rewrite image URLs from the tailnet host to `/uploads/...`, so the worker reads media from disk instead of fetching its own tailnet URL. A symlink `/uploads/uploads -> .` in the uploads volume goes with them. Once that is fixed in the code here, drop the triggers.
