# SMA-77 local run (2026-12-06, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma77-*`, removed after), the backend and the real orchestrator worker
built from this branch (`pnpm run build`, then `dist/`), `next dev` on :4277,
`STRIP_LINKS_FROM_X_POSTS=true` as on forge. X is `fake-x.js`, preloaded into
the backend and the worker: nothing reached X, and every `POST /2/tweets` body
X would have received is logged. One throwaway user (`setup.sh` activates it)
with a fake X channel and a fake LinkedIn channel, no real tokens.

Quoting is option B: our X app is not on X's Enterprise plan, which the
`quote_tweet_id` API field needs, so `XProvider.finalizePost` ends the text
with `https://x.com/i/status/<quote_tweet_id>` and X shows it as a quote. The
stored post keeps only the take. There is no editor field for the setting yet
(the Write editor ticket), so quote posts are created the way the API key and
agents create them: `POST /public/v1/posts` with `quote_tweet_id` in the X
settings.

- `run.sh` → `local-api-run.txt`:
  1. a quote post published now, with a link of its own in the text: the
     stored content is the take only; X got the text with his link stripped
     and `https://x.com/i/status/1996069100000000001` at the end (no
     `quote_tweet_id` field). The quote link is added after stripping, so it
     stays;
  2. the same post without the setting: a plain tweet, no link added;
  2b. the limit: 256 characters + quote is accepted and X's own count of what
     it got is 280; 257 + quote is refused at save (400 `post is too long`),
     no call to X;
  3. a URL instead of an id: 400 `quote_tweet_id must be a tweet id (digits
     only)`, nothing saved, no call to X;
  4. a LinkedIn draft with a stray `quote_tweet_id`: saved as-is. Only
     `x.dto.ts` and `x.provider.ts` mention the field, so no other provider
     reads it;
  5. a quote draft, left for the browser run.
- Browser run (agent-browser, recorded in `sma-77-run.mp4`): sign in as the
  throwaway user, list view, the published quote post's preview, then the
  quote draft's preview, Publish, "Yes, publish it". The worker published it
  and the fake X got the body in `browser-x-calls.txt`: the take followed by
  the quote link.

Screenshots (Next's and CopilotKit's dev-only overlays hidden):

1. `1-list-quote-posts.png`: list view before Publish: the LinkedIn draft and
   the quote draft.
2. `2-preview-published-quote.png`: the published quote post's preview shows
   the stored text, the take only; the quote link is added at publish.
3. `3-preview-quote-draft.png`: the quote draft's preview page.
4. `4-publish-confirm.png`: the Publish confirm step.
5. `5-published-list.png`: after "Yes, publish it": all four X posts
   published (the browser run's quote draft at the top, the 256-character
   one below it).
