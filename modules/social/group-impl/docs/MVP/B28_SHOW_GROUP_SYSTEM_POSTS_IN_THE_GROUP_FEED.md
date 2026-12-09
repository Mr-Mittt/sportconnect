# B28 · Show a group's system posts in the group feed

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** none (B9 already creates the posts)
**Filed:** 2026-12-09, owner: "show group system post". Filed from a `/ticket` session; the scope below is the owner's one-line answer, to be checked against the code at pickup.

## What it does

B9 (done) writes a `GROUP_SYSTEM` post when a member joins ("{name} joined the group", with the inviter when there was one), and the session module writes the same kind of post for group events (`SeasonAnnouncer`, `GroupSessionConfigServiceImpl`). The owner wants these system posts **shown in the group feed, to every member of the group**, for now all of them (no per-type filter).

What is known today, without having run it: the feed query in `PostRepository` (the Home feed side) lists `GROUP_POST` of the user's groups only; and `client/src` has no mention of `GROUP_SYSTEM`, so the client has no rendering for it. Whether the group feed endpoint (`/api/posts/group/*`) already returns them, and what the client does with a post of that type, is **to be checked at pickup**: the fix is on the server (include the type in the group feed read, behind the same membership gate), the client (a card for a system post, no author header, no edit or delete menu, B9 says nobody edits or deletes one), or both. If it is a client display, file or fold in the client part (the client hand-mirrors `postType`, see CLIENT-NOTIF-4).

**To settle at pickup:** the Home feed (it must not start showing them unless the owner says so); the visibility rule through the post `ResourceGate` (availability, then membership); a deactivated author is shown by the display lookup, never "Unknown user"; the notification question (should a join notify anyone?) is not decided here and, if raised, goes to `documentation/md/NOTIFICATION_USE_CASES.md`.

**Out of scope:** new kinds of system post; a per-type filter or a setting to hide them; editing or deleting a system post (B9: nobody can).

**Tests:** a member sees the join post in the group feed; a non-member gets the same refusal as for any group post (IT through the real request pipeline, since it is a visibility rule); the Home feed is unchanged.
