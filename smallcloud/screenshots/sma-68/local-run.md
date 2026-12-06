# SMA-68 local run (2026-12-05, forge)

Throwaway stack: Postgres, Redis and Temporal in their own containers
(`sma68-*`), backend from this branch on :3968 and `next dev` on :4268,
`STRIP_LINKS_FROM_X_POSTS=true` as on forge, no orchestrator worker (nothing
can publish). One throwaway user, one fake X channel (no real token).

- `run.sh` → `local-api-run.txt`: plan-replies (plan, re-plan by id, remove,
  one 422 listing every problem, past date, the 5-per-day cap with dismissed
  cards not counting), plan-day refusing reply cards, hook flip and drag
  refusing them, Approve day (dry run) and the calendar leaving them out,
  the inline editor's route (session only, reply cards only, line breaks
  kept), dismiss on the session route only, a dismissed card refused by the API.
- `seed.sh`: the day in the screenshots, one planned post and three replies.

Screenshots (Mon 2026-12-07 ET; CopilotKit's dev-only inspector hidden):

1. `1-board-replies-section.png`: the Replies section above the timeline:
   original post (a long one in full), author and followers, why reply, the
   draft and its character count. alice's link was stripped from the draft
   (STRIP_LINKS_FROM_X_POSTS); "As planned, before links were removed" shows
   the text Social sent.
2. `2-reply-inline-editor.png`: clicking bob's draft (or Edit) opens the
   inline editor on the card, not the post editor (decided with Postiz PM:
   that editor could schedule the draft as a post of its own). The count
   follows the text as it is typed.
3. `3-reply-after-inline-save.png`: added "Then the config went too, see
   https://smallcloud.ai/notes" and pressed Save. The card is EDITED with the
   original draft kept; in the DB the post is still a DRAFT, `originalText`
   unchanged, `approvedText` the new text (its link stripped by
   STRIP_LINKS_FROM_X_POSTS, as the post editor would), `plannedSlot`
   unchanged.
4. `4-after-dismiss-with-timeline.png`: carol's card dismissed (status
   `dismissed`, post still a DRAFT); the 9:30 post card stays on the timeline.

A day with only reply cards (2026-12-08) shows the Replies section and no
timeline or "Nothing is planned".
