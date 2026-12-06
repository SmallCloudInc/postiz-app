# SMA-77 local run (2026-12-06, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma77-*`, removed after), the backend and the real orchestrator worker
built from this branch (`pnpm run build`, then `dist/`), `next dev` on :4277,
`STRIP_LINKS_FROM_X_POSTS=true` as on forge. X is `fake-x.js`, preloaded into
the backend and the worker: nothing reached X, and every `POST /2/tweets` body
X would have received is logged. One throwaway user (`setup.sh` activates it)
with a fake X channel and a fake LinkedIn channel, no real tokens.

There is no UI for the setting yet (the Write editor ticket adds it), so a
quote post is created the way the API key and agents create one: `POST
/public/v1/posts` with `quote_tweet_id` in the X settings.

- `run.sh` → `local-api-run.txt`:
  1. a quote post published now, with a link in its text: X got
     `quote_tweet_id: 1996069100000000001` and the text with the link
     stripped. The quote is its own field, so link stripping leaves it alone.
     The post is PUBLISHED with its `releaseId` / `releaseURL`;
  2. the same post without the setting: a plain tweet, no `quote_tweet_id`;
  3. a URL instead of an id: 400 `quote_tweet_id must be a tweet id (digits
     only)`, nothing saved, no call to X;
  4. a LinkedIn draft with a stray `quote_tweet_id`: saved as-is. Only
     `x.dto.ts` and `x.provider.ts` mention the field, so no other provider
     reads it;
  5. a quote draft, left for the browser run.
- Browser run (agent-browser, recorded in `sma-77-run.mp4`): sign in as the
  throwaway user, open the calendar, open the quote draft's preview, Publish,
  "Yes, publish it". The worker published it and the fake X got the body in
  `browser-x-calls.txt`: the text and `quote_tweet_id`.

Screenshots (Next's and CopilotKit's dev-only overlays hidden):

1. `1-calendar-quote-posts.png`: the week, with the two posts published by
   `run.sh` (the quote post and the plain one) and the two drafts.
2. `2-list-quote-posts.png`: list view, the LinkedIn draft and the quote draft
   before Publish.
3. `3-preview-quote-draft.png`: the quote draft's preview page.
4. `4-publish-confirm.png`: the Publish confirm step.
5. `5-published-list.png`: after "Yes, publish it", all three X posts are
   published (the browser run's quote draft at the top).
