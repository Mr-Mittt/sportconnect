# CLIENT-SESSION-69 · The season's thread: comments and likes

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-SESSION-43 (the season screens), CLIENT-SESSION-64 (the design); server: SESSION-55 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-43.

A season has a discussion thread and a like, like a session's: `GET|POST .../seasons/{id}/comments`, `POST|DELETE .../seasons/{id}/comments/{commentId}/like`, `POST|DELETE .../seasons/{id}/like` (members of the season's group; the same comment shapes as a session's). **Reuse the session thread component** (the comment list, the composer with the mention picker, the like button) behind a thread hook that takes the endpoint base; do not copy it. The client never uses the season's `postId` (the season's anchor post is in no feed and the posts API answers 404 for it). The group feed shows the season's announcements as the group's system posts (codes `GROUP_SEASON_CREATED`, `_STARTED`, `_FINALISED`, `_CANCELLED`, params `name`, `startDate`, `endDate`, and `by` on created and cancelled; the mirrors and their en and vi sentences are CLIENT-SESSION-43's, this ticket links the post to the season).

**Out of scope:** the system-post copy (43), notifications (not built, `documentation/md/NOTIFICATION_USE_CASES.md`).

**Tests:** the thread hook against the session endpoints and the season endpoints, the like state, MSW, Vitest, a scoped e2e (comment, like, unlike), en and vi. Baselines in `BASELINE-UPDATE-1`.
