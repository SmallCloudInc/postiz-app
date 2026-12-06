# SMA-72 local run (2026-12-05, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma72-*`), the backend from this branch on :3972. No orchestrator worker, no
frontend, nothing reaches X. One throwaway user, one fake X channel (no real
token). `setup.sh` writes 62 ET days (Oct 5 to Dec 5 2026) of cards as Postiz
stores them: 3 published post cards a day at 9:00, 12:30 and 20:00 ET with a
1h and a 24h snapshot, 2 reply cards a day (one sent and edited, one planned),
plus on Dec 1 to 5 an edited card, a failed post, a queued post, a draft and a
deleted post, and a post published before the board that run.sh backfills.

- `run.sh` → `local-api-run.txt` (`check.mjs` reads the pages and compares):
  0. `ingest-stats` backfills `sma72-old` (SMA-66), so the range has a
     backfilled card;
  1. 66 days, `from` after `to`, `2026-02-30`, `2026-12-1` and a made-up
     cursor: each a 422 with a message; an unknown `kind` is a 400;
  2. the whole 62 days: 2 pages (200 + 110 cards), 186 posts and 124 replies,
     no duplicates, no reply in `posts` or post in `replies`, in date and slot
     order. Then each of the 62 days is read with `GET /public/v1/reviews`:
     all 310 cards are identical to the range's (apart from the fields only
     the range adds), and the range has no card that no day has;
  3. `kind=post` and `kind=reply` for a week: only that kind, same values;
  4. Dec 1 to 5 in full: `publishStatus` `published`, `error`, `scheduled`,
     `planned`; `hook`, `finalText` and `edited` for the edited card; the
     deleted post `sma72-1202-3` is left out; one post and one reply card in
     full, with the stats history and windows in ET;
  5. the backfilled card on its ET publish day, `backfilled: true`;
  6. the Postgres statement log while reading the 62 days: per page one
     `PostReview` and one `Post` query (Prisma's batched relation load), plus
     the API key's `Organization` and `Subscription` lookups. No N+1, and no
     write;
  7. every row of `Post` and `PostReview` is unchanged after all the reads.
- No screenshot: the route has no UI.
