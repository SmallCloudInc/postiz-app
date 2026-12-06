# SMA-66 local run (2026-12-05, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma66-*`), the backend from this branch on :3966, `next dev` on :4266 for
the board. No orchestrator worker, nothing reaches X. One throwaway user, one
fake X channel (no real token). `setup.sh` writes the posts as Postiz stores
them once published (`PUBLISHED`, `releaseId`, `releaseURL`), none with a
review card.

- `run.sh` → `local-api-run.txt`:
  0. the posts, with an md5 of their text and their `updatedAt`;
  1. `GET /public/v1/reviews?date=2026-11-20`: no cards;
  2. `ingest-stats` for two published posts with no card, a thread reply, a
     draft, a queued post, a deleted post and an unknown id: the two
     published posts are `updated` and `backfilled`, the rest `notFound`;
     `verifiedImpressions` only on the snapshot that sent it;
  3. the post rows are unchanged (text, state, date, `updatedAt`);
  4. `GET /public/v1/reviews` for Fri Nov 20 ET: both cards, `scheduled`,
     `backfilled: true`, at their publish time, with their stats and the 1h
     and 24h windows in ET;
  5. a later 7d snapshot goes to the same card (`backfilled: []`);
  6. an alias metric name for a published post with no card: 422, no card;
  7. `plan-day` can't re-plan a backfilled card (the post is published);
  8. a card planned on the board as before: `updated`, nothing backfilled.
- `1-board-backfilled-cards.png`: `/review?date=2026-11-20` after step 5: the
  two backfilled cards on their ET publish times with their stats and 1h /
  24h / 7d windows, and in the day's winners. Next's dev overlay hidden.
