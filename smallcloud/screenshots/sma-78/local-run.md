# SMA-78 local run: slot engine with jitter

This ticket adds a library service only: no route, no screen. There is nothing to click in a browser, so it was run against a real Postgres through the real Prisma client, the way the endpoints that use it later will call it.

## Unit tests

    pnpm exec vitest run libraries/nestjs-libraries/src/database/prisma/compose-slots

21 tests. They also pass with `TZ=UTC`, `Asia/Tokyo`, `America/Los_Angeles` and `Europe/London`, so the server's own timezone doesn't change the slots.

## Real database (`check.ts`)

1. Start a throwaway Postgres: `docker run -d --name sma78-postgres -e POSTGRES_USER=sma78 -e POSTGRES_PASSWORD=sma78 -e POSTGRES_DB=sma78 -p 127.0.0.1:55478:5432 postgres:17-alpine`
2. Push the schema (unchanged by this PR): `DATABASE_URL=postgresql://sma78:sma78@127.0.0.1:55478/sma78 pnpm dlx prisma@6.5.0 db push --skip-generate --schema ./libraries/nestjs-libraries/src/database/prisma/schema.prisma`
3. Run: `DATABASE_URL=postgresql://sma78:sma78@127.0.0.1:55478/sma78 TS_NODE_TRANSPILE_ONLY=1 TS_NODE_COMPILER_OPTIONS='{"module":"commonjs"}' node -r ts-node/register -r tsconfig-paths/register smallcloud/screenshots/sma-78/check.ts`
4. Remove it: `docker rm -f sma78-postgres`

It seeds an organization, two X channels and posts, then checks:

- the slots of both DST switch days and the days around them (2026-10-31 to 11-02, 2027-03-13 to 03-15);
- today's slots with the real clock: only the ones after now; a past slot is a 422;
- 10,000 jitter draws with the real `Math.random`: every one is 3:00 to 17:59 after the slot;
- the free-slot check on Postgres: a post at the jittered time takes the slot (422 naming the post, the slot in ET and UTC); another channel, the post itself (`ignorePostId`), a reply card, a thread reply and a deleted post don't take it; a post 1 s before the slot or 18:00 after it is outside it, one 17:59 after it is inside.

The output is in `local-run.txt` (ALL PASSED).
