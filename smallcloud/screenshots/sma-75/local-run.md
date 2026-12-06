# SMA-75 local run (2026-12-06, forge; re-run after rebasing onto #36)

Backend only: this ticket has no UI (the desk pages are SMA-76), so every route was exercised over HTTP the way its callers use it: the API key as Social calls it, a signed-in session as the Research, Replies and Weekly pages call it.

Throwaway stack: Postgres, Redis and Temporal in their own containers (`sma75-*`), the backend built from this branch on :3985 with `GROWTH_DESK_INTEGRATION_ID=sma75-viperfx`. No orchestrator worker, no frontend, nothing reaches X. `setup.sh` registers a local test user (and a second organization), adds two fake X channels with no real token (`@viper_fx`, the desk's, and `@hirecrew_app`), and one draft post.

- `db-push-prod-copy.txt`: the newest production deploy backup (`deploy-v2.26.0-smallcloud.27`) restored into a throwaway database in `sma75-postgres`, then `prisma db push` from this branch. `pg_dump -s` before and after differ only by the two new tables, their 3 indexes and 4 foreign keys; a second push says it is already in sync; every `Post`, `Integration` and `Organization` row is identical. The copy was dropped afterwards.
- `run.sh` → `local-api-run.txt`:
  1. a push of 3 post and 2 reply items, one item in full;
  2. the same push again: same ids, every item `unchanged`, the table's rows identical (`updatedAt` included);
  3. 10 identical pushes at the same moment: one `created`, nine `unchanged`, one row; a direct duplicate insert hits the unique index;
  4. caps: 16 posts or 9 replies on a day is a 422 and writes nothing; two pushes racing for the 15th slot: one 201, one 422, the day ends at 15;
  5. one request with a problem in every item (text fields, unknown field, sizes, bad and past dates, the @hirecrew_app channel, bad metrics, a bad kind, a missing field, a duplicate): one 422 listing all 16 problems, nothing written; not an array, empty, 51 items;
  6. reads by day and kind, 135 items over two pages of 100 with no item repeated or missing, a bad cursor, a bad status;
  7. GET, PATCH while new, PATCH of text, unknown and identity fields (one 422), used with its post, a used item can't be changed or deleted and is skipped on re-push, a past day's new item can still be changed, DELETE of a new item, another organization's key refused;
  8. session routes: read replies, dismiss, the dismissed reply is skipped on re-push, the API key can't reopen it, he reopens it and Social updates it, no session is a 401;
  9. weekly: Social's push, his verified figures on the session route, Social's second push keeps them, Social reads them back; verified fields, an unknown field, a non-object payload, a Tuesday, a 64 KB payload and @hirecrew_app are refused; the API key can't reach the verified box;
  10. the tables as stored.
- `env-unset.txt`: with `GROWTH_DESK_INTEGRATION_ID` unset (a second backend on :3986), every route is a 422 saying so.
- No screenshot: these routes have no UI yet.
