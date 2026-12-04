# B26 · Suggested public groups: public groups the caller is not in, newest active broadcast first, each with its broadcast

**Status:** `IN PROGRESS`
**Type:** New Feature
**Depends on:** none (it feeds `CLIENT-GROUP-DISCOVERY-1` in `client/docs/BACKLOG_MVP.md`)
**Filed:** 2026-12-04, the owner asked for a "Groups you may want to join" list on the Groups page's "All groups" screen. Today no endpoint serves it: `GET /api/groups/public` returns public groups without any broadcast, and `GET /api/posts/broadcast` returns active broadcasts only for the groups matching the caller's sports (`getGroupIdsBySportProfiles`), not for arbitrary public groups. This ticket is the server half; the screen is the client ticket.

## What it does
A new read, for example `GET /api/groups/suggested?sportId=&page=&size=10` (the exact path is decided at pickup), returns a page of **public groups the caller is not in**, each with its **newest active broadcast**. Who uses it: a normal signed-in user looking for a group to join. Entry point: the Groups page's "All groups" state.

- **Which groups:** public (`is_private = false`), active, the caller is not a member, the caller has no pending join request to it and no pending invitation to it (those already show in the client's Join requests and Invitations sections), and it is **not full** (see below). `sportId` is optional: the client sends the active sport pill when the user has a sport profile, and sends nothing for a user with no sport profile (all public groups). An unknown or empty sport gives an empty page, not an error.
- **Order:** groups that have an **active broadcast** first, newest broadcast first; then the groups without one, newest group first (owner, 2026-12-04: "list them last"). A group has at most one active broadcast at a time (the existing `POST_BROADCAST_ALREADY_ACTIVE` rule), so "its newest broadcast" is its active one (`post_type = GROUP_BROADCAST`, active, `broadcast_end_time` in the future).
- **Full groups are excluded** (scope change, owner, 2026-12-04, at pickup): `createJoinRequest` refuses a group at member capacity (`checkMemberCapacityNotExceeded`), so a suggested card for a full group would carry an "Ask to join" button that is certain to fail. Every group has a limit: its type's `max_members` (`group_settings.group_type_id` to `group_types`: DEFAULT 50, STANDARD 100, PREMIUM 500 in the dev data); a group is full when its member count has reached it.
- **Page size:** 10 by default, with a "Load more" on the client; the page boundaries must be stable (a broadcast starting or ending between two pages must not duplicate or skip a group).
- **Answer per group:** the fields of `GroupSearchResponse` (id, sport, name, description, avatar, member count, creator name, `isMember` is always false here) plus a nullable `broadcast`: a **reduced view** of the post (post id, text, created time, end time, the author's name and avatar), not the full `PostResponse` (no comments, likes or hashtags).

## The rule that is new: a public group's broadcast is visible to a non-member
The owner decided (2026-12-04) that a broadcast is visible to non-members when the group is public. That is a deliberate exception to "group posts are membership-gated". Keep it as narrow as possible:
- only this endpoint returns it, only as the reduced view, only for a group that is public **and** active **and** whose broadcast is active (availability: not deleted, not ended, group active; then visibility: the group is public), following the two-question shape of `ResourceGate<T>` (`documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md`);
- `GET /api/posts/{id}`, the group feed and the comments of that post stay membership-gated: a test must prove a non-member still gets 403 there.

## Design questions to answer at pickup (the design review rules apply)
- **Two domains.** Groups live in group-impl, posts in post-impl; no cross-domain join and IDs only. Likely shape: group-impl lists the candidate public group ids (public, active, not a member, no pending request or invitation, sport filter) and asks a new **batch** method on `post-api` (`active broadcast per groupId` for a list of ids) once, then orders and pages. No per-group query inside a loop (N+1 rule). Decide how ordering and paging work across the two domains (an in-memory sort of the candidates, bounded and with a stated ceiling, or a two-phase page: groups with a broadcast ordered by the post query, then the rest by group age) and how the page key stays stable (`hasBroadcast`, broadcast time, group id).
- **Authors.** The broadcast's author is shown by name: resolve every author in one `UserService.getUserSummariesByIds` call (a display lookup, it includes deactivated accounts, owner rule SESSION-66).
- **Index.** `idx_posts_broadcast_active (group_id, broadcast_end_time)` exists; check the plan with a real PostgreSQL `EXPLAIN` on the batch lookup, not only H2.
- **Two at once.** A read; the only concurrency is a broadcast ending between pages (see the page key above).

## Account lifecycle
A deactivated caller is refused on every authenticated path since A25 (the filter checks `isActive` on each request); the IT still covers it explicitly. A deactivated *author* of a broadcast is still shown by name (display rule); a deactivated group owner does not hide an active public group.

## Census, errors, client
- New endpoint: no existing consumer. `GET /api/groups/public` and `GET /api/posts/broadcast` are unchanged.
- No new `errorCode` expected (the page parameters follow the existing paging rules); if one appears, its en and vi entry goes in the client ticket or the same change (C12).
- No new client-mirrored enum. The client types the response from this DTO: `CLIENT-GROUP-DISCOVERY-1`.
- No notification: asking to join already notifies the owners through the existing join-request flow.
- Release notes: a `SERVER.md` line (new endpoint) when built; no migration expected.

**Out of scope:** a recommendation algorithm (this is "newest broadcast first", not "best match"), keyword search inside the list (the existing `GET /api/groups/public` has it), changing who can read a group's posts, the broadcast composer, joining without a request.

**Tests:** Spock for the candidate rules, the ordering and the reduced view; an integration test through the real pipeline (`GroupErrorCodesIntegrationTest` style): a non-member sees a public group's broadcast through this endpoint, the same non-member still gets 403 from `GET /api/posts/{id}` and the group feed, a private group, a group the caller is in, a group with a pending request or invitation and an inactive group never appear, the sport filter, ordering (broadcast groups first, newest first, then the rest), stable paging across two pages, a deactivated caller refused, one batched lookup (no N+1); a real-PostgreSQL `EXPLAIN` of the batch lookup recorded in the summary.

## Pickup findings (2026-12-04)
- **Precedent for the sport filter:** `GroupServiceImpl.getPublicGroups` takes a plain `sportId`/`sportIds` `IN` filter with no check that the caller holds a profile for the sport; B26 follows it (the client sends the active sport, the server does not gate on it).
- **Joining is always a request:** `createJoinRequest(userId, {groupName, message})` creates a pending request for the owner or admin for any group, public or not; there is no direct join. "Ask to join" on the client is that call.
