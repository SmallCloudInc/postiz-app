# SMA-69 local run (2026-12-05, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma69-*`), backend from this branch on :3969, the real orchestrator worker
from this branch, `next dev` on :4269, `STRIP_LINKS_FROM_X_POSTS=true` as on
forge. X is `fake-x.js`, preloaded into the backend and the worker: nothing
reached X, and `local-api-run.txt` lists every call X would have received
(the tweet lookups and the exact `POST /2/tweets` bodies). One throwaway user,
one fake X channel (no real token).

- `run.sh` → `local-api-run.txt`:
  1. plan-replies keeps the links in the drafts; 2. the card's Save keeps them;
  3. no send route on the API key (`/public/v1`, 404); 4. the confirm step
  (dry run) sends nothing; 5. a deleted target (422) and an unreachable X
  (422), both still drafts, X only got the lookups; 6. Send: X got
  `reply.in_reply_to_tweet_id` and the text with both links, the post is
  PUBLISHED with `releaseId` / `releaseURL`, `GET /reviews` and
  `GET /public/v1/reviews` return them, and `review-stats_<postId>` is
  running with its 1h timer; 7. a second Send is refused; 8. a second reply
  to the same tweet: the dry run says `alreadyReplied`, the send goes out and
  the card is flagged `already_replied`; 9. Approve day leaves reply cards
  out; 10. an ordinary post saved through `POST /public/v1/posts` with a link,
  `in_reply_to_tweet_id` and `__review_reply` in its settings: stored
  link-stripped without `__review_reply`, and Post now sends a plain tweet,
  no reply, no link.; 11. `PUT /public/v1/posts/:id/settings` with both
  reply keys stores no `__review_reply` either.
- `seed.sh`: the day in the screenshots (Sun 2026-12-06 ET).

Screenshots (CopilotKit's and Next's dev-only overlays hidden):

1. `1-board-reply-send.png`: Send next to Dismiss and Edit on each draft card;
   the drafts keep their links; erin's card was sent, marked SENT with a link
   to the tweet and the time in ET.
2. `2-send-confirm.png`: the confirm step for alice's card: who it replies to,
   the exact text, and that it goes live now.
3. `3-send-confirm-already-replied.png`: dave's card answers a tweet that
   already got a reply: the confirm step warns, Send is still allowed.
4. `5-after-send.png`: after "Yes, send it" on alice's card: SENT, with its
   link; the fake X got `reply.in_reply_to_tweet_id: 1996069200000000001`
   and the link in the text.
5. `6-flagged-already-replied.png`: the run's day: dave's sent card flagged
   ALREADY REPLIED; bob's and carol's (422s) are still drafts with Send.
