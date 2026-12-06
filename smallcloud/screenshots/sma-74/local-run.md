# SMA-74 local run (2026-12-06, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma74-*`), the backend (:3974) and the real orchestrator worker from this
branch, `next dev` on :4274. X is `fake-x.js`, preloaded into the backend and
the worker: nothing reached X. One throwaway user (`sma74@example.com`,
registered by `setup.sh`), one fake X channel (no real token).

The desk's own route (SMA-79's `POST /compose`) isn't built yet, so a desk save
is played the way it will run: the post is saved through the API
(`POST /public/v1/posts`, Post now on the session route), and `driver.js`
calls the real `ReviewsService.saveComposeCard` from the backend build with
the nominal slot.

- `run.sh` → `local-api-run.txt` (day: tomorrow, Mon Dec 7 2026 ET):
  0. existing cards: a `plan-day` post at 9:00 AM ET and a reply card;
  1. a desk draft for the 12:30 PM slot: card `planned`, `origin: compose`;
  2. a desk post queued for the 2:30 PM slot at its jittered time, 2:41:23 PM:
     card `scheduled`, `plannedSlot` 2:30 PM, post `publishDate` 2:41:23 PM;
  3. Post now: draft, card, Post now, card again. The worker published it
     through the fake X, and `review-stats_<postId>` is RUNNING with its 1h
     timer;
  4. `/range` today to tomorrow: compose cards with `origin: "compose"`, the
     nominal `plannedSlotET` and the jittered `publishDateET` (2:30 PM vs
     2:41 PM); the plan-day and reply cards `origin: null`. Same `origin` on
     `GET /public/v1/reviews`;
  5. hook flip on the compose draft: 400; the plan-day card still flips;
  6. Approve day (dry run): compose draft refused, queued compose post in
     `alreadyScheduled`, plan-day card scheduled;
  7. `plan-day`: re-plan by `postId` (422), `remove` (422), a new post in its
     slot (422), `replaceDay` keeps it in `skipped`;
  8. `saveComposeCard` on the plan-day card: refused, card unchanged;
  9. existing cards still read as before, `origin: null`.
  10. a drag on the board (`PUT /reviews/:id/slot`) of the compose draft: 400,
      nothing moved;
  11. the board's post editor saves the compose draft with new text and
      another date: the card takes the text as `originalText` (no
      `approvedText`, still `planned`) and keeps its nominal 12:30 PM slot.

Browser (agent-browser, signed in as the throwaway user on `next dev`;
CopilotKit's and Next's dev overlays hidden):

1. `1-board-compose-and-board-cards.png`: `/review?date=2026-12-07`: the
   plan-day card (9:00 AM), the compose draft at its nominal 12:30 PM slot,
   the queued compose post at its nominal 2:30 PM slot, and the reply card.
   Compose cards have only hook A.
2. `2-approve-day-refuses-compose-draft.png`: Approve day's confirm step:
   only the plan-day card is scheduled; the compose draft stays a draft,
   "It was written in the desk, schedule it there"; the queued compose post
   is listed as scheduled before, at its jittered 2:41 PM.
3. `3-after-approve-day.png`: after "Schedule 1 posts": the database has the
   plan-day post QUEUE at 9:00 AM and the compose draft still DRAFT,
   `planned`. A hook flip sent from the signed-in page
   (`PUT /reviews/<compose draft>/variant`) came back 400 "was written in the
   desk, it has no hook variants".
4. `4-post-now-compose-card-published.png`: today's board: the Post now
   compose card, scheduled, at the time it was pressed.
5. `5-walkthrough.mp4`: the browser session above (sign in, board, Approve
   day, today's board).
