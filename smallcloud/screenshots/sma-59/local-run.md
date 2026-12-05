# SMA-59 local run (2026-12-05, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma59-*`), backend on :3959 and `next dev` on :4259 from this branch,
`STRIP_LINKS_FROM_X_POSTS=true`, no orchestrator worker (nothing can publish).
A throwaway user with one X and one LinkedIn channel (rows inserted with fake
tokens). Three posts planned for Mon 2026-12-07 ET with
`POST /public/v1/reviews/plan-day`:

| id | channel | slot (ET) | variant A |
|---|---|---|---|
| cmxam88490000fwqzf90u1fr0 | X | 09:30 | Most teams have a review problem, not a writing problem. (B and C too) |
| cmxam884o0001fwqzf0ocp1zc | X | 13:00 | Ship the boring version first. Read more at smallcloud.ai/blog |
| cmxam884s0002fwqz1vr67vnp | LinkedIn | 17:00 | A planned LinkedIn post for Monday. |

## 1. The board opens on a chosen day

`/review?date=2026-12-07` opened on Monday, December 7, 2026 with the three
cards (`1-board-opens-on-dec-7.png`). "Next day" changed the URL to
`?date=2026-12-08` (Tuesday), "Previous day" back to `?date=2026-12-07`.
`/review?date=2026-02-31` (not a real day) fell back to today, Saturday,
December 5, 2026.

## 2. A card opens the post editor

Clicking the 1 PM X card's text opened the calendar's editor modal for that
post: "Create Post", the X channel, the date 12/07/2026 01:00 PM, Save as
draft / Schedule, preview (`2-card-opens-post-editor.png`).

## 3. Save as draft with an edit

Added a line "Then make it good, one review at a time." and pressed Save as
draft. In the DB:

```
Post cmxam884o0001fwqzf0ocp1zc | DRAFT | 2026-12-07 18:00:00 UTC | live
  <p>Ship the boring version first. Read more at</p><p>Then make it good, one review at a time.</p>
PostReview | edited
  originalText: Ship the boring version first. Read more at
  approvedText: Ship the boring version first. Read more at\nThen make it good, one review at a time.
```

Same post id, still a draft, plannedSlot unchanged; the card shows EDITED with
"Original draft" (`3-card-after-editor-save.png`).

## 4. Save without changes

Opened the 9:30 card and pressed Save as draft without touching it: the review
stayed `planned`, `approvedText` null.

## 5. X link rule

Typed " https://smallcloud.ai/blog/review" at the end of the X post and saved
as draft. The editor's save stripped it (X with STRIP_LINKS_FROM_X_POSTS):

```
Post: <p>Ship the boring version first. Read more at</p><p>Then make it good, one review at a time. </p>
PostReview: edited | Ship the boring version first. Read more at\nThen make it good, one review at a time.
```

## 6. Schedule from the editor

Opened the LinkedIn card, added " See you Monday." and pressed Schedule (as
on the calendar):

```
Post cmxam884s0002fwqz1vr67vnp | QUEUE | 2026-12-07 22:00:00 UTC
PostReview | scheduled | approvedText: A planned LinkedIn post for Monday. See you Monday.
```

The card shows SCHEDULED (`4-edited-and-scheduled-cards.png`).

## 7. get_review (API key)

`GET /public/v1/reviews?date=2026-12-07&timezone=America/Toronto`:

```
{"postId":"cmxam88490000fwqzf90u1fr0","status":"planned","state":"DRAFT","originalText":"Most teams have a review problem, not a writing problem.","approvedText":null}
{"postId":"cmxam884o0001fwqzf0ocp1zc","status":"edited","state":"DRAFT","originalText":"Ship the boring version first. Read more at","approvedText":"Ship the boring version first. Read more at\nThen make it good, one review at a time."}
{"postId":"cmxam884s0002fwqz1vr67vnp","status":"scheduled","state":"QUEUE","originalText":"A planned LinkedIn post for Monday.","approvedText":"A planned LinkedIn post for Monday. See you Monday."}
```

## 8. Routes

```
POST /reviews/nope/editor-save (session)              404
PUT  /reviews/<id>/text (session, the removed inline route)  404
POST /reviews/<id>/editor-save (API key only)          401
```

## 9. After the review fixes: the slot follows the editor, and a schedule can be undone

The editor's writes were made in the DB (the date moved, the state set back to
DRAFT), then `POST /reviews/:postId/editor-save` was called as the board does:

```
## move 9:30 card to 15:00 ET in the editor (draft save)
{"postId":"cmxam88490000fwqzf90u1fr0","status":"planned","approvedText":null,"plannedSlot":"2026-12-07T20:00:00.000Z"}
## scheduled LinkedIn card saved back as a draft, text unchanged
{"postId":"cmxam884s0002fwqz1vr67vnp","status":"approved","approvedText":"A planned LinkedIn post for Monday. See you Monday.","plannedSlot":"2026-12-07T22:00:00.000Z"}
## save again, nothing changed
{"postId":"cmxam88490000fwqzf90u1fr0","status":"planned","approvedText":null,"plannedSlot":"2026-12-07T20:00:00.000Z"}
## Approve day dry run now uses the new slot
{"scheduled":[{"postId":"cmxam884o0001fwqzf0ocp1zc","publishDate":"2026-12-07T18:00:00.000Z"},{"postId":"cmxam88490000fwqzf90u1fr0","publishDate":"2026-12-07T20:00:00.000Z"},{"postId":"cmxam884s0002fwqz1vr67vnp","publishDate":"2026-12-07T22:00:00.000Z"}],"refused":[],"alreadyScheduled":[]}
```

Reopening the moved card in the editor shows 12/07/2026 03:00 PM.
