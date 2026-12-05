# SMA-45: X Article end to end test

Run on 2026-12-05 against the production Postiz on forge (`smallcloud` at 3f37f878).

## Postiz side (done)

Test draft `cmxajvc6d0006mu9e8uzej4k0` on @viper_fx, made with `postiz-drafts.create`:

- `settings`: `post_type: article`, `article_title: "SMA-45 test article (do not publish)"`, `article_status: draft`, `article_cover` (generated image `41051846-3db3-46eb-bfbc-f550003795ca`).
- Date 2027-01-15 16:00 UTC. State `DRAFT`, never scheduled. No thread replies.
- Preview: https://forge.tail87a29.ts.net:4007/p/cmxajvc6d0006mu9e8uzej4k0?share=true

What worked:

- `postiz-drafts.create` accepted the article settings as given, passed `XDto` validation and stored them (`who_can_reply_post` defaulted to `everyone`).
- The share preview shows the ARTICLE pill and the rich text: h2, h3, bold, underline, bullet list (`1-share-preview-article-draft.png`).
- The title and cover don't show in any preview; that is how the article indicators shipped (only the pill), not a regression.

What failed:

- **`<ol>` is dropped on save.** `sanitizePostContent` (`libraries/helpers/src/utils/sanitize.post.content.ts`), applied to every post body in `create.post.dto.ts`, has no `ol` in `ALLOWED_TAGS`. The two numbered items are stored as bare `<li>`, shown as bullets in the preview, and `articleContentState` in `x.provider.ts` would send them to X as plain paragraphs, not `ordered-list-item`. The `XDto` `post_type` description tells agents `ol` is supported. The editor has no ordered list either, so this only hits API and agent drafts. Not fixed here (out of scope).

## X side (waiting for Tharshan's go)

Not run. Creating the draft on X means Postiz must process the post (schedule it), which calls `api.x.com/2/articles/draft` on the @viper_fx account. With `article_status: draft` it stops there: nothing goes public, and the release URL is `https://x.com/i/articles`. That step, and whether X Premium is required, is recorded here once Tharshan gives the go.
