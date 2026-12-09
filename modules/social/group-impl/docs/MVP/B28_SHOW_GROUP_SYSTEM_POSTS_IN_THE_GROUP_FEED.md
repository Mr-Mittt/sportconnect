# B28 · Show a group's system posts in the group feed

**Status:** `DONE` (2026-12-09)
**Type:** Enhancement
**Depends on:** none (B9 already creates the posts)
**Filed:** 2026-12-09, owner: "show group system post". Filed from a `/ticket` session; the scope below is the owner's one-line answer, to be checked against the code at pickup.

## What it does

B9 (done) writes a `GROUP_SYSTEM` post when a member joins ("{name} joined the group", with the inviter when there was one), and the session module writes the same kind of post for group events (`SeasonAnnouncer`, `GroupSessionConfigServiceImpl`). The owner wants these system posts **shown in the group feed, to every member of the group**, for now all of them (no per-type filter).

What is known today, without having run it: the feed query in `PostRepository` (the Home feed side) lists `GROUP_POST` of the user's groups only; and `client/src` has no mention of `GROUP_SYSTEM`, so the client has no rendering for it. Whether the group feed endpoint (`/api/posts/group/*`) already returns them, and what the client does with a post of that type, is **to be checked at pickup**: the fix is on the server (include the type in the group feed read, behind the same membership gate), the client (a card for a system post, no author header, no edit or delete menu, B9 says nobody edits or deletes one), or both. If it is a client display, file or fold in the client part (the client hand-mirrors `postType`, see CLIENT-NOTIF-4).

**To settle at pickup:** the Home feed (it must not start showing them unless the owner says so); the visibility rule through the post `ResourceGate` (availability, then membership); a deactivated author is shown by the display lookup, never "Unknown user"; the notification question (should a join notify anyone?) is not decided here and, if raised, goes to `documentation/md/NOTIFICATION_USE_CASES.md`.

**Out of scope:** new kinds of system post; a per-type filter or a setting to hide them; editing or deleting a system post (B9: nobody can).

**Tests:** a member sees the join post in the group feed; a non-member gets the same refusal as for any group post (IT through the real request pipeline, since it is a visibility rule); the Home feed is unchanged.

## Scope change 2026-12-09 (owner, at the pickup): the server stamps the group's sport

**Root cause found at pickup (code read, not yet reproduced in a browser):** the server already returns `GROUP_SYSTEM` posts in `GET /api/posts/group/{id}` and the group tab shows every returned post, but the client `Feed` filters by the sport pill (`post.sportId === sport || (showSportless && sportId === null)`, `showSportless` false) and `createSystemPost` never sets a `sportId`, so every system post is hidden under a sport pill. The Home feed and the combined view are **not** in scope: the posts show in the group's Posts tab only.

**Decision (owner):** make it consistent instead of patching the filter. The **server** takes the group's `sportId` and stores it on `GROUP_POST` and `GROUP_SYSTEM` posts, ignoring what the request says; the **client** stops sending the group's `sportId`. Today a `GROUP_POST`'s sport is whatever the client sent (`useGroupsPageData` sends `selectedGroupSportId`) and the server stores it as is. Two commits: the server first, then the client.

**Consequences found:** `updatePost` copies `request.getSportId()` onto the post for every editable type, so a group post's sport must stay as stored; `requireValidSportAndTarget` returns early for a non-`USER_FEED` post, so a group post has never needed the member's own sport profile and the derivation changes nothing there; `groups.sport_id` is required on create (`@NotNull`) and no update path exists, so a group's sport does not change today; the two session-module callers of `createSystemPost` (`SeasonAnnouncer`, `GroupSessionConfigServiceImpl`) go through the same post-impl method and need no change; existing rows need a backfill (system posts have `NULL`).

**Out of scope:** the Home feed and the combined view; a group changing its sport later; any change to what a system post says.

## Implementation summary (2026-12-09)

**Root cause.** The group feed already returned system posts; the client's sport-pill filter hid every post with `sportId === null`, and system posts were written with no sport.

**Server** (commit `5956fa9`). `GroupService.getGroupSportId(groupId)` (one projection read, `GroupRepository.findSportIdById`). `PostServiceImpl.createPost` stamps it on `GROUP_POST` and `GROUP_BROADCAST` and ignores the request's `sportId`; `createSystemPost` stamps it on `GROUP_SYSTEM` (covers the welcome post, `SeasonAnnouncer` and the group-session config); `updatePost` changes the sport of a `USER_FEED` post only. Migration `V126__group_posts_take_the_group_sport.sql` sets `posts.sport_id` from `groups.sport_id` for every group-typed post, overwriting mismatches (idempotent). Checked in a rolled-back transaction on the dev Postgres: 69 `GROUP_SYSTEM` rows change, none of the 5 `GROUP_POST` or 2 `GROUP_BROADCAST`.

**Client** (commit `ce56bc3`). `useGroupsPageData` no longer sends `sportId` on create or on a broadcast update; `PostType` gains `GROUP_SYSTEM`.

**Tests.** Spock: `PostServiceImplSpec` (6 new B28 cases), `GroupServiceImplSpec` (2); IT `GroupPostSportIntegrationTest` (5: group post and broadcast ignore a wrong sport, edit keeps it, system post carries it and is in the group feed and not the Home feed, non-member 403); three mutations killed (create uses request sport, system post without sport, update copies request sport). Client: a `Feed.test.tsx` case (a `GROUP_SYSTEM` post with the group's sport shows under its pill and under All, one with no sport is hidden; killed by flipping `showSportless`); 113 Vitest files / 1038 tests in `features/groups`, `features/feed` and the store pass; `tsc` clean. Owner checked the group tab in the browser. **Not run:** Playwright e2e (no spec mentions the sent sport), visual baselines (no screenshot is expected to change), the V126 statement on H2 (PostgreSQL-only SQL).

**Not changing / known.** A group's sport cannot change today; a future ticket that allows it must decide what happens to the stamped posts. Release: server first, client `Depends on: server >= 0.6.0` (version assumed, confirm at `/release`).
