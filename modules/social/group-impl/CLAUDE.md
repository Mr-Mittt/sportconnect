# CLAUDE.md — group-impl

Sports group lifecycle: creation, 3-tier role permissions, member management,
join request workflow, and per-group settings.

## Dependencies

| From | Why |
|---|---|
| `modules/social/group-api` | GroupService interface + all DTOs |
| `modules/common` | ApiResponse<T>, shared exceptions |
| Spring Security | `@PreAuthorize` on write endpoints |
| ~~`modules/location/location-api`~~ | **Removed by GROUP-1**: it was only used by the removed `updateGroupRecurrence`. Display-time enrichment stays client-side (`GET /api/locations/{id}`), not a dependency here. |

## Role Hierarchy

| Role name (string) | Level | Permissions |
|---|---|---|
| `"group_owner"` | 3 | Delete group, transfer ownership, update settings, all admin actions |
| `"group_admin"` | 2 | Manage members (not owner), accept/decline join requests |
| `"group_member"` | 1 | Post (if settings allow), like, comment |

Roles are **pre-seeded strings** from V007 migration. Always fetch by name via
`GroupRoleRepository.findByRoleName()` — never create roles programmatically.

## Key Classes

| Class | Purpose |
|---|---|
| `GroupServiceImpl` | 600+ line service; all business logic and permission guards |
| `GroupController` | 36 endpoints at `/api/groups` |

## Endpoints

```
// Group CRUD
POST   /api/groups                                         ROLE_USER
GET    /api/groups/{groupId}
GET    /api/groups/user/{userId}
GET    /api/groups/public
GET    /api/groups/suggested?keyword=&sportIds=&countryId=&regionId=&page=&size=10   ROLE_USER (B26) - "Groups you may want to join" and the Join Group dialog's search, one endpoint: public groups the caller is not in (no pending request or pending_user invitation, not full), each with the text of its newest active broadcast; optional filters keyword (name contains), sportIds, and the place: regionId, else countryId, else none (the narrower wins and is never widened; the server does not default it from the caller); groups with an active broadcast first (newest first), then the rest newest first; paged by page number, the broadcasts decide the order over every eligible group (no cap)
PUT    /api/groups/{groupId}
DELETE /api/groups/{groupId}

// Members
POST   /api/groups/{groupId}/members
DELETE /api/groups/{groupId}/members/{targetUserId}
PUT    /api/groups/{groupId}/members/{targetUserId}/role
GET    /api/groups/{groupId}/members
GET    /api/groups/{groupId}/members/search?q=&size=   member-only (B23) - name search for tagging: id, full name, avatar; the app's one name rule (user-impl, SESSION-GL-64); size default 5, ceiling 20; 404 GROUP_NOT_FOUND checked before 403 GROUP_MEMBER_REQUIRED
PUT    /api/groups/{groupId}/transfer-ownership
DELETE /api/groups/{groupId}/leave

// Join Requests
POST   /api/groups/join-requests
PUT    /api/groups/join-requests/{requestId}/accept
PUT    /api/groups/join-requests/{requestId}/decline              optional body {reason} (B36, max 500, trimmed, blank = none): the text of the requester's group.join_request.rejected notification; not stored on the request
GET    /api/groups/{groupId}/join-requests
GET    /api/groups/join-requests/user/{userId}

// Group Info (B19/GRP-9) — privacy-gated: a non-member of a private group gets a
// groupId/groupName/isPrivate-only stub, everyone else gets every field
GET    /api/groups/{groupId}/info                          legacy path, kept unchanged — reserved for a different future purpose, not general data going forward. GroupInfoResponse.
GET    /api/groups/{groupId}/generalData                   canonical GET path, separate GroupService method + DTO (GroupGeneralDataResponse) from /info above — same fields today, deliberately not shared, since the two are expected to diverge. Client's useGroupGeneralData hook uses this one.
PUT    /api/groups/{groupId}/generalData                   owner or admin — groupName/description/rules/schedule (isPrivate stays on the generic PUT /{groupId} above); since B35 a raw avatarUrl/coverUrl is refused unless it is the stored legacy string

// Group pictures (B35) - the only way to change a group's avatar or cover; owner or admin; 404 GROUP_NOT_FOUND, then 403 GROUP_ADMIN_REQUIRED (a deactivated caller too), then the media codes
PUT    /api/groups/{groupId}/avatar                        {mediaId}: claims a picture the caller uploaded (purpose GROUP_AVATAR), releases the previous one, replies with the general data and the new signed URL
DELETE /api/groups/{groupId}/avatar                        releases the uploaded avatar and clears it; a group with none is unchanged
PUT    /api/groups/{groupId}/cover                         same with purpose GROUP_COVER
DELETE /api/groups/{groupId}/cover

// Settings
GET    /api/groups/{groupId}/settings
PUT    /api/groups/{groupId}/settings

// GROUP-1: `GET/PUT /api/groups/{groupId}/recurrence` (GROUP-RECUR-1) is removed; a group's regular sessions are configured in the session domain (`/api/sessions/group/{groupId}/settings|recurrences`, SESSION-GROUP-4)

// Group fund (B29) - settings only; the tasks are B30. 404 GROUP_NOT_FOUND is checked before any 403
GET    /api/groups/{groupId}/fund                          any member: state {setUp, enabled, treasurerId, treasurerName, currency, openingBalance, balance, ownerOrAdmin, treasurer, paymentInfo (B37)}; a plain member sees only enabled=false for a disabled fund (the Treasurer also gets paymentInfo)
PUT    /api/groups/{groupId}/fund                          {enabled, treasurerId?, openingBalance?}: owner or admin; the FIRST enable needs an active-member Treasurer, later on/off ignores the two extra fields
PUT    /api/groups/{groupId}/fund/payment-info             Treasurer only (B37): {bankName, accountNumber, accountHolder, note} replaces the four text fields (limits 100/50/100/500, blank = empty); 400 GROUP_FUND_PAYMENT_FIELD_TOO_LONG {field,max}; 403 GROUP_FUND_TREASURER_ONLY for anyone else
PUT    /api/groups/{groupId}/fund/payment-info/qr          Treasurer only (B37): {mediaId} claims a GROUP_FUND_QR picture, releases the previous one; DELETE on the same path releases and clears it. The state carries paymentInfo (signed qrUrl, updatedById/Name/At)
PUT    /api/groups/{groupId}/fund/treasurer                owner or admin, any time: moves the old Treasurer's OPEN, DONE and DECLINED tasks to the new one in the same transaction (B31) and tells the new Treasurer (`group.fund.task.transferred`)

// Group fund tasks (B30) - all under /api/groups/{groupId}/fund; 404 GROUP_NOT_FOUND, then 403 GROUP_MEMBER_REQUIRED, then 404 GROUP_FUND_NOT_ENABLED; a task is visible only to its author and assignee
POST   /api/groups/{groupId}/fund/inflows                  Treasurer only: {assigneeIds, amount, message?, deadline?}, one OPEN task per assignee (the Treasurer may be one); default deadline = end of the month in Asia/Ho_Chi_Minh
POST   /api/groups/{groupId}/fund/outflows                 any member: {amount, message?, deadline?}; the assignee is the Treasurer
POST   /api/groups/{groupId}/fund/contributions              any member: {amount, message?}; a CONTRIBUTION task (member = author, Treasurer = assignee) created DONE; the Treasurer verifies (money in) or declines; a declined one waits for the member (verify = accept, CANCELLED; reject = back to DONE)
POST   /api/groups/{groupId}/fund/expenses                 Treasurer only: {amount, message}; VERIFIED on creation, balance drops in the same transaction
POST   /api/groups/{groupId}/fund/tasks/{taskId}/{done|decline|verify|reject|cancel}   optional body {comment}; remind has no body (B31: every step, remind included, writes a `group.fund.task.*` outbox event for the other party; an edit writes none)
PUT    /api/groups/{groupId}/fund/tasks/{taskId}           author: {amount?, message?, deadline?}; amount and message only while the assignee has not answered (409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED), deadline in any non-final status, no reset, no notification
GET    /api/groups/{groupId}/fund/tasks?as=assignee|author&status=&page=&size=   the caller's own tasks only, default OPEN+DONE, newest first, size <= 50
GET    /api/groups/{groupId}/fund/history?page=&size=      any member: verified entries only (a declined task the author accepts ends CANCELLED, so every history entry moved money; counted is always true)

// Permission checks
GET    /api/groups/{groupId}/permissions/is-owner
GET    /api/groups/{groupId}/permissions/is-admin
GET    /api/groups/{groupId}/permissions/is-member
GET    /api/groups/{groupId}/permissions/user-role
```

## Run Tests

```bash
./gradlew :modules:social:group-impl:test
./gradlew :modules:social:group-impl:test --tests "com.sportconnect.social.group.service.GroupServiceImplSpec"
```

## Key Business Rules (enforced in service)

1. One owner per group — auto-assigned on `createGroup`; cannot be removed; cannot be set via `updateMemberRole`
2. Owner cannot leave — must call `transferOwnership` first, then `leaveGroup`
3. One pending request per user per group — `createJoinRequest` checks for existing pending before creating
4. `transferOwnership` — new owner must be an existing member; previous owner becomes `group_admin`
5. Settings defaults on create: `allowMemberPosts=true`, `requirePostApproval=false`, `allowMemberInvites=false`
6. `getGroupSettings` requires membership — non-members get `ForbiddenException` (`GROUP_MEMBER_REQUIRED`, 403 since A11 — every owner/admin/member permission failure in this service is a coded 403, state conflicts are coded 409s, see `documentation/md/ERROR_CODES.md` § group)
7. Every path that inserts a `GroupMember` row must also trigger the `GROUP_SYSTEM` welcome post
   (B9) via the private `postWelcomeMessage(groupId, newMemberId, inviterId)` helper — pass
   `inviterId = null` for a self-requested join (no one to credit), or the actual inviter's id
   when the join came through an invitation (including an owner/admin's `addMember`-initiated
   one, B9). When adding a new member-join path in the future (e.g. a new invite mechanism),
   check whether it needs this wired in too, the same way B7's `enforceMemberCapacity` had to be
   added to every insertion path. The post is authored by `resolveGroupOwnerId(groupId)` (the
   *current* owner, not `createdBy`) — there is no dedicated system user account. All member-insert
   paths funnel through the private `finalizeMembership(groupId, userId, creditedInviterId)`
   helper (B11) — capacity check + `GroupMember` insert + welcome post in one place; a new
   member-join path should call this rather than reinventing the three steps.
8. `group_join_requests` and `group_invitations` are independent tables with no DB-level link, but
   the service layer keeps them reconciled (B11) so the same (group, person) pair can't sit as two
   unrelated pending items:
   - `createInvitation`: an owner/admin's own invitation skips `pending_owner` — created directly
     at `pending_user` (or `accepted`, if rule 2 below fires in the same call).
   - **Four** places an invitation is about to become `pending_user` check for a `pending` join
     request from the same person first — `approveInvitation`'s normal transition, the owner/admin
     direct-create path above, `addMember` (B9's owner/admin direct-add, which also creates a
     self-approved `pending_user` invitation), **and B14's `recordCoInviterIfNew`** (an owner/admin
     joining an already-pending invitation as a co-inviter auto-approves it, same reasoning as the
     direct-create path) — if a pending join request exists, the invitation goes straight to
     `accepted`, the join request is marked `accepted` too (not left dangling), and membership is
     finalized then and there. All four route through the shared `acceptJoinRequestAsSideEffect`
     helper. `approveInvitation` and B14's `recordCoInviterIfNew` additionally share
     `transitionInvitationTowardPendingUser` (B14) for the "mutate an existing invitation" shape —
     `createSelfApprovedInvitation`/`addMember` build a brand-new row instead, so they keep their own
     inline copy of the same check rather than being forced through that helper. `addMember`'s rule-2
     check was missed in B11's initial pass and added in a follow-up fix the same day — when adding a
     fifth path that creates or mutates an invitation into `pending_user`, check whether it needs this
     wired in too.
   - `createJoinRequest`: if the requester already has a `pending_user` invitation for this group,
     no ordinary pending row is created — a `GroupJoinRequest` is created directly as `accepted`,
     crediting the invitation's approver as `reviewedBy`, and the invitation is accepted too.
   - Deliberate consequence: a single real join event can leave two `accepted` rows (one
     invitation, one join request) for the same (group, person) — no attempt is made to merge or
     suppress either. See `modules/social/group-impl/docs/MVP/B11_JOIN_INVITATION_RACE_CONDITIONS.md`
     and the note on client ticket GRP-7 (`client/docs/BACKLOG_MVP.md`) for the display-side
     follow-up.
   - Full rule diagrams: `documentation/md/adr/JOIN_GROUP_ADR.md` §5.
9. **A `GroupInvitation` row can have multiple inviters (B14).** `group_invitation_inviters`
   (`invitation_id`, `inviter_id`, unique per pair) tracks every member who has invited a given
   person to a given group — when a second member tries to invite someone who already has an
   in-flight invitation, no second `GroupInvitation` row is created; the second person is recorded
   here instead (unless already recorded). `GroupInvitation.inviterId` stays the original/first
   inviter, immutable, kept only for backward compatibility — the authoritative list is
   `group_invitation_inviters`, surfaced via `GroupInvitationResponse.inviterFullNames`. Every path
   that creates a new `GroupInvitation` row must also insert a `group_invitation_inviters` row for
   its creator (`createInvitation`, `createSelfApprovedInvitation`, `addMember` all do); a new
   invitation-creating path in the future needs to do the same, the same way B9's welcome post and
   B7's capacity check had to be wired into every insertion path.

10. **SESSION-81 — a permanent member number per group.** `GroupMemberNumberServiceImpl` (api `GroupMemberNumberService`, V107): `getMemberNumbers(groupId, userIds)`, `getUserIdsByMemberNumbers(groupId, numbers)` and (SESSION-76) `findMemberNumbers(groupId, userIds)`, the read that **never allocates** (a GET naming a user id from the URL must use it, not `getMemberNumbers`). A number is unique inside the group, **never reused and kept when a member leaves** (the `group_members` row is deleted on leave, so the number lives in its own table `group_member_numbers (group_id, user_id, member_no)`, with the last number handed out in `group_member_number_counters`; no foreign keys). It is **allocated the first time it is asked for** (not by the join paths, so rule 7 does not apply to it): `GroupMemberNumberWriter` gives the missing users the next numbers in user-id order under a row lock on the group's counter, each call in a transaction of its own (`REQUIRES_NEW`, so a caller's long transaction, the statistics engine's counting, never holds the lock); the loser of a race creating the counter absorbs the duplicate-key error. The migration numbered the members that existed, in joined order. The session module stores the number in a group's statistics rows instead of the 36-character user id; **never renumber or delete a number**, it would break every row that names it. `GroupMemberNumberServiceImplSpec` and `GroupMemberNumbersIntegrationTest` (including six threads numbering one group at once) are the checks; PostgreSQL's own lock with two real instances is not run.

11. **B26 - suggested public groups.** `GroupService.getSuggestedGroups(callerId, keyword, sportIds, countryId, regionId, pageable)` builds its list in memory over one candidate query (`GroupRepository.findSuggestedCandidates`: public, active, not a member, no `pending` join request, no `pending_user` invitation, member count below the group type's `max_members`, and the optional filters in the SQL: the keyword as a case-insensitive part of the name, `sportIds`, `regionId` else `countryId`, the place filters written `CAST(:x AS long) IS NULL OR ...` like the session queries; the service normalises a blank keyword and an empty sport list to no filter and lets a region win over a country, owner 2026-12-04; **no fallback to a wider place**, an empty region stays empty, and the server never reads the caller's own place), asks **post-api for the broadcast times of every candidate** (`PostService.getActiveBroadcastCreatedAt`, two columns, chunks of 1,000 ids, no per-group call; **no cap by group age**, so the newest broadcast is on top whatever the age of its group), orders with the pure `SuggestedGroupOrdering` (broadcast groups first by broadcast time, then the rest by group age, the id breaks every tie), then fetches the broadcast **texts** (`PostService.getActiveBroadcastContents`) **for the page's groups only** and reads only the page's group rows as a projection (`SuggestedGroupRow`: id, sport, name, avatar, country, region). The card carries no description, creator, broadcast author or time (owner, 2026-12-04: the card does not show them, so they are not read). The broadcast text of a public group leaves the membership gate **only** through this read; `post-impl` keeps just the ids `GroupService.getPublicActiveGroupIds` confirms are public and active, so a private group's broadcast cannot leave even if a later caller passes its id. A `pending_owner` invitation does not exclude a group (the invitee does not see it). Full groups are left out because `createJoinRequest` refuses them. `GET /api/groups/public` is no longer called by the client (its removal is B27). `SuggestedGroupsIntegrationTest` is the real-pipeline check.

12. **B29 - the group fund's settings** (`GroupFundService`/`GroupFundServiceImpl`, `GroupFundController`, V128 `group_funds` + `group_fund_tasks`; design `docs/GROUP_FUND_DESIGN.md`). `leaveMember` and `removeMember` call `groupFundService.requireMemberMayLeave(groupId, userId, removal)` before deleting the row: the Treasurer and a member with an `OPEN` or `DONE` task (author or assignee) get a coded 409, even when the fund is disabled. **Lock order**: the member's `group_members` row first (`findByGroupIdAndUserIdForUpdate`), then the fund row; the first enable locks the group's settings row. The Treasurer change and the guard share the member-row lock, so "make X Treasurer" and "X leaves" cannot both pass their checks. `GroupFundServiceImpl` uses repositories, never `GroupService` (that would be a cycle). `group_funds.balance` is written only at creation here; B30 moves it by an atomic SQL update, never from an entity. Author equal to assignee on a task is valid. `GroupFundIntegrationTest` is the real-pipeline check (including a two-thread race); PostgreSQL's own lock and two instances are not run.

13. **B30 - the group fund's tasks** (`GroupFundTaskService`/`GroupFundTaskServiceImpl`, `GroupFundTaskRules` the pure who-may-do-what table, `GroupFundTaskGate` availability = active group + enabled fund, visibility = author or assignee, `GroupFundTaskController`; V128 holds the tables, V130 the contribution kind). **Every transition is ONE compare-and-set native update** whose SQL is a constant on `GroupFundTaskRepository` (status, the actor's own party and the enabled fund must still match; the verify also matches the amount and assignee it read), so the loser gets `409 GROUP_FUND_TASK_STATE_CHANGED`; a verify that moves money then runs `GroupFundRepository.addToBalance` (`balance = balance + :delta`, never read-modify-write) in the same transaction. Money moves on the status a verify starts from: `OPEN`/`DONE` to `VERIFIED` moves it (InFlow +, OutFlow -), `DECLINED` ends `CANCELLED` (author_action `ACCEPTED`) and moves none (V130 also converted the old `VERIFIED`+`ACCEPTED` rows); the author cancels or edits amount/message only while `assignee_action` is null (owner, 2026-12-11); a `CONTRIBUTION` (V130 kind) is authored by the member, assigned to the Treasurer, created `DONE`, verified/declined by the Treasurer, and a Treasurer change moves it like an OutFlow; `balance = opening + the sum of counted entries`. A new status or action value must also be added to `GroupFundTaskRules`, the response's `actions` and the client enum mirror. Author equal to assignee is valid (a self task verifies from `OPEN`, offers no remind; **marking it `DONE` is DONE + VERIFY in the same transaction**, owner 2026-12-12, so the balance moves at once and no `done` event is written; **declining it is also accepting the decline**: `CANCELLED` at once, no money; a self task is listed only as the assignee's, `as=author` leaves it out). Remind changes no state; since B31 it writes its outbox event (the checks above still apply). `GroupFundTaskIntegrationTest` is the real-pipeline check (including three two-thread races); `GroupFundTaskPostgresRaceTest` runs the exact SQL constants on a real PostgreSQL; two real instances are not run.

14. **B31 - the group outbox and the fund notifications** (`GroupOutboxEvent`/`GroupOutboxEventRepository`/`GroupOutboxWriter`, `GroupOutboxRelayJob`, V129 `group_outbox_events`; payload `GroupFundTaskEvent` and keys `GroupFundEventTypes` in group-api; the consumer is `notification-impl`'s `GroupEventsConsumer`/`GroupEventProcessor`, queue `notification.events.group`, binding `group.fund.task.*`). Every task step writes its row **in the caller's transaction** through `GroupOutboxWriter.record` (never a `REQUIRES_NEW`), after its compare-and-set and balance move succeeded, so a refused or rolled-back step announces nothing. `GroupFundTaskServiceImpl.publish` fixes the recipient when the row is written: the other party of the actor (the assignee when the author acts, the author when the assignee acts); nothing is written when that is the actor, or there is no assignee (a self task, a direct expense). The consumer re-checks the recipient is active (`getActiveUserIds`), records on `GROUP` + the group id (one row per group and type) and dedups by message id. A Treasurer change moves `MOVABLE_STATUSES` (`OPEN`, `DONE`, `DECLINED`; the leave guard's `BLOCKING_STATUSES` stays `OPEN`, `DONE`) and writes one `transferred` event to the new Treasurer when something moved, else one `group.fund.treasurer.assigned` (the first enable writes that one too; never to the actor). **The fund's settings also write `GROUP_SYSTEM` posts** (`GROUP_FUND_ON`, `GROUP_FUND_OFF`, `GROUP_FUND_TREASURER_CHANGED`, authored by the owner, in the caller's transaction; `PostService` is `@Lazy` in `GroupFundServiceImpl`, the same cycle as `GroupServiceImpl`'s). **B21 reuses this table**: add its keys and the notification binding's pattern, never a second table. The relay has no retry cap (C14) and two instances may publish a row twice (the consumer drops the second). `GroupFundTaskOutboxIntegrationTest` (rows per step), `GroupEventsConsumerIntegrationTest` (real RabbitMQ) and `GroupOutboxRelayJobSpec` are the checks; two real instances draining the table are not run.

15. **B21 - join request and invitation notifications** (same outbox as rule 14; keys `GroupMembershipEventTypes`, payload `GroupMembershipEvent` in group-api; `GroupMembershipEventPublisher` holds every recipient rule and `GroupServiceImpl` only calls it, in the caller's transaction). Eight keys (B36: `joinRequestDecided` takes the reviewer's optional reason as the `message` of a decline only, an approval never carries one): `group.join_request.{created,approved,rejected}` and `group.invitation.{created,pending_approval,accepted,declined,declined_by_owner}`. Recipients are fixed when the row is written: the owner and every admin (`GroupMemberRepository.findManagerUserIds`, one query) for a new request and a `pending_owner` invitation; the requester for a decision; the invitee when an invitation becomes `pending_user`; every inviter on the invitation (`GroupInvitationInviterRepository.findInviterIds`, the original and the co-inviters) for an answer. The actor is always dropped from the audience. **A new path that auto-accepts a pending join request must keep calling `acceptJoinRequestAsSideEffect` (it writes `join_request.approved`) and also write `invitation.accepted` for the invitation that triggered it**; a new path that makes an invitation `pending_user` must write `invitation.created`. Not notified: cancelling a request or invitation, a repeated co-invite, removal, leave and role changes. `getGroupNamesByIds` (a display lookup, inactive groups included) gives notification rows on a GROUP their `entityTitle`. `GroupMembershipOutboxIntegrationTest` (every trigger, the four auto-accept paths, the nothing-written cases) and `GroupEventsConsumerIntegrationTest` (real RabbitMQ: the bindings, the message, the title) are the checks; two real instances are not run.

16. **B35 - a group's avatar and cover are uploaded pictures** (`GroupPictures`, V133 `groups.avatar_media_id` / `cover_media_id`; `media-api` `MediaService`). Every group picture is in the **private bucket**, public groups included, so a URL is **signed and expires** (same text for an hour): the row keeps only the media id and **every read resolves the URL**, never a stored one. A response builder never reads `group.getAvatarUrl()` directly: it calls `GroupPictures.avatarUrl / coverUrl` with a map from **one** `GroupPictures.urlsFor(groups)` (or `urlsForIds`) call per page (the N+1 rule; `GroupPictureIntegrationTest` counts the `getUrls` calls); a new response that carries a group picture does the same, and the legacy `avatar_url` / `cover_url` string is only the fallback for an old group. Pictures change only through `setGroupPicture` / `removeGroupPicture` (the four endpoints above): the group row is locked first (`findActiveByIdForUpdate`, so two admins cannot leave an attached picture nobody points at), then `canManageMembers` and an explicit `UserService.getActiveUserIds` check (a deactivated owner or admin is `GROUP_ADMIN_REQUIRED`), and only then `claim`; `claim` and `release` join the transaction. A set clears the legacy string. `createGroup`, `updateGroup` and `updateGroupGeneralData` take **no** media fields and no URL: a raw `avatarUrl` / `coverUrl` is `400 MEDIA_RAW_URL_NOT_ALLOWED` unless it equals the stored legacy string. A group flipping private or public moves no object. A non-member of a private group never gets a picture (the read returns 403 or a stub with no image, and lists contain public groups only). A soft-deleted group keeps its pictures attached. `GroupPictureIntegrationTest` (MinIO) and `GroupPicturePostgresRaceTest` (real PostgreSQL, two threads) are the checks; R2 and two real instances are not run.

17. **B37 - the Treasurer's payment details** (`GroupFundServiceImpl.setPaymentInfo` / `setPaymentQr` / `removePaymentQr`, `GroupFundPaymentText` the pure field rules, V137 seven nullable `payment_*` columns on `group_funds`, `GroupFundPaymentInfoResponse` inside `GroupFundStateResponse.paymentInfo`; design `docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`). **Only the Treasurer writes** (not the owner or an admin): every write goes through `lockFundForTreasurer`, which reads the fund with `findByGroupIdForUpdate` and checks the Treasurer **under that lock** plus an explicit `getActiveUserIds` check (a deactivated Treasurer is `GROUP_FUND_TREASURER_ONLY`, the filter's cache can still let one through for 60 s); `changeTreasurer` takes the same lock, so an old Treasurer's edit racing it loses. Never take the member row lock in these paths (lock order stays member, then fund). Check order: `GROUP_NOT_FOUND`, `GROUP_MEMBER_REQUIRED`, `GROUP_FUND_NOT_SET_UP`, `GROUP_FUND_TREASURER_ONLY`, then the field and media codes. The QR follows B35's pattern (`claim` with `GROUP_FUND_QR`, then `release` of the old one, in the caller's transaction; the same id again is a no-op); the row keeps only the media id and **every read resolves a signed URL with one `getUrls` call** (never stored). **Never log the values** (an account number is personal data); the INFO line says only which parts are set. The details **stay when the Treasurer changes** (owner, 2026-12-23); `payment_updated_by` is the guard the client uses to warn. In `buildState` a disabled fund shows a plain member nothing and the Treasurer **only** `paymentInfo` (balances stay hidden as before); `paymentInfo` is null when no text and no picture is set. Text rules: trimmed, blank is null, the three single-line fields collapse whitespace and line breaks, the note keeps its line breaks; limits are checked after cleaning and answer `GROUP_FUND_PAYMENT_FIELD_TOO_LONG` `{field, max}`. `GroupFundPaymentInfoSpec` + `GroupFundPaymentTextSpec` (Spock) and `GroupFundPaymentInfoIntegrationTest` (real MinIO; includes a two-thread race of an old Treasurer's edit against `changeTreasurer`) are the checks; PostgreSQL's own lock with two instances and a real banking-app scan of the stored QR are not run.

## Gotchas

- `Group.schedule` is free-text, owner-editable prose. The structured `recurrence*` rule that used to sit beside it (and `GroupSettings.autoGenerateSessions`) was removed by GROUP-1 (V097, destructive); nothing in this module knows about session generation any more.
- `getGroupOwnerId(groupId)` (SESSION-GROUP-4) is the public form of `resolveGroupOwnerId`: the group's *current* owner, for another domain that must author a server-written group post as the owner or create a session as the owner; no access check of its own. The group-session configuration (settings, recurrences, generation; `modules/session`) does not live in this module.
- `getActiveGroupIdsForMember(userId)` (SESSION-GROUP-12) is the batch form of `isGroupMember`: the ids of the **active** groups a user belongs to, one ids-only query (`findActiveGroupIdsByUserId`). `getGroupIdsForMember` (the feed's) deliberately still includes inactive groups; do not swap one for the other.
- Role names are plain strings — always use the exact values `"group_owner"`, `"group_admin"`, `"group_member"` when querying or comparing.
- `canManagePosts()` is defined in `GroupServiceImpl` but not called anywhere — placeholder for the future post-approval flow.
- `GroupMember.joinedAt` is set by `@PrePersist` — do not set it manually.
- `GET /{groupId}/info` is kept **unchanged** — `GroupController.getGroupInfo` /
  `GroupService.getGroupInfo` / `GroupInfoResponse` — even though the fields it returns currently
  line up 1:1 with the newer `GET /{groupId}/generalData` (B19/GRP-9,
  `GroupController.getGroupGeneralData` / `GroupService.getGroupGeneralData` /
  `GroupGeneralDataResponse` — a fully separate method/DTO, not shared with `/info`, since the two
  are expected to diverge). The client's `useGroupGeneralData` hook uses the `/generalData` path
  only. The user has flagged `/info` for a **different future purpose** — don't repurpose or remove
  it without checking with them first, and don't assume "general data" owns this path just because it
  currently returns the same response shape.
