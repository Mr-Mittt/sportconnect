# CLIENT-SESSION-82 · Group leaderboard reset date picker

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** SESSION-105 (server, session backlog)
**Filed:** 2026-12-18, paired with SESSION-105 (owner request via `/ticket`).

A group owner or admin sets, changes or clears the group leaderboard's reset date from the group settings (date picker limited to today and earlier, from the group's creation date; a confirm dialog says the board will count only games from that date and the all-time statistics stay). The group Leaderboard shows a "Counting from {date}" label when a reset is set. Members see the label only.

While `resetState` is `PENDING` on the member statistics or the Leaderboard, the screen shows an "Updating after a reset" notice, the picker and the manual refresh are disabled (with the 409 `SESSION_GROUP_RESET_IN_PROGRESS` copy), and the client re-checks until `READY`.

The new group system-post code (reset set, changed, cleared) renders in the group feed, and the new coded errors (future date, before the group's creation, statistics off, reset in progress) have `errors:codes` entries, all in en and vi in the same change. The hand-mirrored types (`statsResetAt`, `resetState`, the new system codes) are added with it, along with the MSW handlers.

**Out of scope:** seasons, region and country boards, the statistics screens' layout (they keep showing all-time).

**Tests:** Vitest for the picker limits, the label and the pending notice; an e2e flow with the MSW handlers for set, change, clear and pending.
