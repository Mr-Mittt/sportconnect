# Notification Use Cases

A running list of "should this event notify someone?" candidates found anywhere in the app —
tickets, `/vision` sessions, `/feature` scoping, bug write-ups — collected here so they don't stay
buried in whichever doc first raised them. There is no notification feature (push or in-app) built
yet anywhere in the codebase. This file exists so that when one is finally scoped, there's already
a real list of concrete triggers to design against instead of starting from a blank page.

## How to use this file

- Log a new candidate whenever a "should X notify Y" question comes up and isn't resolved on the
  spot — don't just leave it as an unresolved bullet in that feature's own doc; add it here too,
  with a pointer back to the source.
- Entries are numbered `NOTIF-<n>`, sequential, never reused even if a candidate is rejected.
- Status values: `CANDIDATE` (logged, not yet designed) · `CONFIRMED` (product decision made that
  this should notify — still not built) · `BUILT` (shipped, link the ticket) · `REJECTED`
  (considered and explicitly dropped — say why).
- When the notification feature itself is eventually scoped (via `/feature`), this file is the
  starting input — every `CONFIRMED`/`CANDIDATE` entry becomes a concrete case the design has to
  cover, not a fresh brainstorm.

---

## Use cases

### NOTIF-1 · New comment on a session you're in
**Date added:** 2026-08-07
**Status:** `BUILT` (`SESSION-15`, 2026-08-18) · corrected by `SESSION-20` (2026-08-19)
**Source:** `documentation/md/vision/SESSION_COMMENTS_VISION.md` (open question, originally not
resolved), confirmed in `documentation/md/vision/NOTIFICATION_MODULE_VISION.md`

When a participant posts a comment on a session (`SESSION-10`/`CLIENT-SESSION-8`), the other
participants (`JOINED`/`REQUESTED`/`INVITED`) now get notified — confirmed as part of the
notification-module vision session, one of the v1 session-domain triggers (highest rollout
priority of the four domains scoped: session > post > group > friend). Filed as **SESSION-15** in
`modules/session/docs/BACKLOG_MVP.md`, which shipped once `modules/common`'s C3 and
`modules/notification`'s NTF-1/NTF-2 unblocked it — so this is now **`BUILT`**.

**Correction (`SESSION-20`, 2026-08-19):** as first built, this notified nobody unless the session
was `SCHEDULED` or `ONGOING` — the shared recipient-resolution method applied that gate internally,
so a comment on a `COMPLETED` session (a post-game recap, which `SessionGate` explicitly permits)
wrote its outbox row correctly and then fanned out to zero people. Fixed by making the
session-status filter an explicit per-caller parameter. **The confirmed rule is now: if you can
comment on it, your comment notifies** — every lifecycle status, `CANCELLED` included (settled at
that ticket's pickup: "why was this cancelled?" is exactly when a participant wants to hear about
it). The other three fan-out events are unchanged and remain scoped to `SCHEDULED`/`ONGOING`.

### NOTIF-2 · A JOINED participant leaves a session
**Date added:** 2026-08-18
**Status:** `CONFIRMED` (2026-08-18)
**Source:** user request while reviewing session notification coverage, filed directly as `SESSION-19`

When a participant who was `JOINED` leaves a session (`DELETE /api/sessions/{sessionId}/leave`),
the other currently-`JOINED` participants get notified — confirmed, filed as **SESSION-19** in
`modules/session/docs/BACKLOG_MVP.md`, **`DONE` (2026-08-19)**. Deliberately scoped to the real
leave case only, not `leaveSession`'s other two outcomes (declining an invite, cancelling a join
request) — see the ticket for why.

Recipients are gated to sessions in `SCHEDULED`/`ONGOING` (the shared
`getParticipantIdsByStatuses` behavior, confirmed as intended at pickup). The client cannot yet
render this type — `getNotificationText` has no case for it, so it shows the generic fallback;
tracked as **CLIENT-NOTIF-3** alongside the same gap for `session.status.started` (NOTIF-3).

### NOTIF-3 · A session you're in transitions to ONGOING
**Date added:** 2026-08-19
**Status:** `BUILT` (`SESSION-18`, 2026-08-19)
**Source:** logged retroactively at `SESSION-20` pickup — `SESSION-19`'s write-up already refers to
this trigger as "NOTIF-3", but no entry was ever added here, so the number was dangling. Recorded
now so the numbering stays truthful and this file remains the complete list it claims to be.

When `SessionGenerationJob` moves a session from `SCHEDULED` to `ONGOING`, its currently-`JOINED`
participants get notified. Built as **SESSION-18**. No real actor — a scheduled job made the
transition, not a user — which is why `NotificationServiceImpl.recordEvent` had to learn to handle
a null `actorId`. Recipients are gated to `SCHEDULED`/`ONGOING` sessions, unchanged by `SESSION-20`.
The client cannot yet render this type (generic fallback text); tracked as **CLIENT-NOTIF-3**.

### NOTIF-4 · Should a deactivated user still receive notifications?
**Date added:** 2026-08-19
**Status:** `CANDIDATE`
**Source:** surfaced during `SESSION-20`'s account-lifecycle check; out of scope there, logged here
rather than left as a loose bullet in that ticket.

Not a new trigger — a **cross-cutting filter question** affecting every existing and future one.
Nothing in the notification path filters recipients by account state today: a deactivated user
(`isActive = false`) stays in `session_participants`, so every fan-out event still resolves them as
a recipient and writes them a `Notification` row. Fan-out recipient resolution
(`SessionService.getParticipantIdsByStatuses`) checks participant status and session status only,
and `NotificationServiceImpl.recordEvent` doesn't consult `UserService` at all.

Open questions for whoever scopes this:
- Suppress at write time (never record it) or at read time (record, hide from the feed)? Write-time
  loses the history if the account is later reactivated; read-time keeps rows for accounts that may
  never come back.
- Does the answer differ for single-recipient events (a join request addressed to a specific user)
  vs. fan-out?
- Interacts with **U12** in `modules/user/user-impl`'s backlog, which tracks the broader "a
  deactivated user must not be able to interact with the app" gaps. This is the *inbound* side of
  that rule — the user isn't acting, they're being written to — so it may or may not belong under
  the same fix.

### NOTIF-5 · Friend request received / accepted
**Date added:** 2026-08-28
**Status:** `BUILT` (`U13`, 2026-08-28)
**Source:** `documentation/md/vision/NOTIFICATION_MODULE_VISION.md` (the "Friend (`user-impl`)" v1
trigger — friend request received, friend request accepted; declined stays silent), logged here
retroactively at U13 pickup so this file stays the complete list it claims to be.

When a friend request transitions into `PENDING` (a fresh request, or a re-send that reactivates a
previously `DECLINED`/`CANCELLED`/stale-`ACCEPTED` row), the receiver is notified
(`user.friend_request.created`). When a request is accepted — explicitly via `acceptFriendRequest`
or implicitly via the U10 crossed-request path — the original sender is notified
(`user.friend_request.accepted`). `declineFriendRequest` deliberately publishes nothing.

Built as **U13** (`modules/user/user-impl`): transactional-outbox producer (`user_outbox_events`,
`UserOutboxRelayJob`) plus the `modules/notification` consumer (`UserEventsConsumer` /
`UserEventProcessor`, queue `notification.events.user`, pattern `user.*.*`). `Notification.entityType
= "USER"`, `entityId` = the counterparty user id. The client cannot yet render these two types —
`getNotificationText` has no case for them, so they show the generic fallback; tracked as a
**CLIENT-NOTIF-*** follow-on ticket.

### NOTIF-6 · Session matches a user's sport profile attributes
**Date added:** 2026-09-02
**Status:** `CANDIDATE` — unresolved
**Source:** session-attribute-schema design session (A17 / SESSION-23).

When a session is created with structured attributes (A17's session schema), should users whose
sport profile attributes for that sport "match" be notified? Open: what "match" means (any shared
attribute value? a threshold?), opt-in vs opt-out, and interaction with SESSION-8 discovery
ranking (which may make a passive surface the better answer than a push).

### NOTIF-7 · A PREPARING session auto-cancelled without being completed
**Date added:** 2026-09-14
**Status:** `CANDIDATE`
**Source:** SESSION-24 scoping (`/ticket` session) — surfaced, not resolved on the spot.

When the new auto-cancel job (SESSION-24) cancels a `PREPARING` session because its
`scheduledStart` passed without location/fee being completed, should the creator (and, separately,
anyone who already joined a `PREPARING` session while it was joinable) be notified? Not resolved
here — SESSION-24 explicitly leaves this out of scope.

### NOTIF-8 · Security notice after a password change or a self-deactivation
**Date added:** 2026-10-19
**Status:** `CANDIDATE`
**Source:** U24 scoping (`/workon user U24`) — surfaced, not resolved on the spot.

U24 emails a one-time code to confirm a deactivation or a password change, but sends nothing once the change
is done. Should the account's email also get a plain notice ("your password was changed" / "your account was
deactivated"), so the owner of a hijacked session or mailbox learns of it? Open: email only (Keycloak itself can
send a "password updated" mail through its own email theme) or also an in-app notification, and whether the
deactivation notice belongs in the A26 re-activation flow's wording. U24 leaves it out of scope.

### NOTIF-9 · Notice to the old address after an email change
**Date added:** 2026-10-20
**Status:** `CANDIDATE`
**Source:** ACCOUNT-7 pickup (`/workon client account-7`), filed as part of user U26 — surfaced, not resolved on the spot.

U26 lets a signed-in user change the account email after confirming with the password or a code emailed to the
current address. Should the **old** address get a plain notice ("your email was changed to j***@…") so the owner of
a hijacked session learns of it and can react? Same family as NOTIF-8. Open: email only or also in-app, whether the
new address gets anything (it gets the A33 verification mail only when the user asks), and whether the notice can
be sent at all when the old address was never verified. U26 settles it at pickup.

### NOTIF-10 · A PREPARING session becomes SCHEDULED (and its edits while PREPARING)
**Date added:** 2026-11-11
**Status:** `CANDIDATE`
**Source:** SESSION-46 scoping (`/ticket` session) — surfaced, not resolved on the spot.

SESSION-46 makes `PREPARING` a fully editable draft that the host leaves with an explicit Schedule action. Should the people who already joined or requested a `PREPARING` session be told when the host schedules it ("the details are final")? Related: every successful edit while `PREPARING` already fans out `session.details.updated` to the joined participants, which may be chatty while a host edits several times; should those be throttled or batched until Schedule? Open: recipients (joined only, or also requested/invited), one notice or one per edit, and how it relates to NOTIF-7 (the auto-cancel of a `PREPARING` session that never got scheduled).

**Partly answered (2026-11-17, owner, SESSION-67):** what changed in a `PREPARING` edit is told in the discussion thread, one system comment per changed field; the generic notification stays as it is, and throttling it remains open. **Built 2026-11-18 (SESSION-67):** one comment per field whose stored value changed, in the same transaction, no comment notification.

### NOTIF-11 · A result record is added, changed or deleted in a session
**Date added:** 2026-11-12
**Status:** `DECIDED` (2026-11-17, SESSION-GL-63)
**Source:** `/feature` game logging scoping (SESSION-50) — surfaced, not resolved on the spot.

SESSION-50 lets any joined participant (or any group member in a group session) add, change and delete result records in an ONGOING or COMPLETED session. Should the other players in a record be told when a record naming them is added, changed or deleted ("a game with you was logged")? Open: whether it is noise during a busy session (a digest or only after the session ends), whether a deletion or edit made by someone else should notify the players it names, and who counts as the actor. SESSION-50 sends nothing. Filed as SESSION-GL-63 on 2026-11-15 (system comment plus notification), because CLIENT-GL-39 commands leave no comment in the thread; the open points above are settled there at pickup.

**Decision (2026-11-17, owner, SESSION-GL-63):** every participant (`JOINED`, `REQUESTED` and `INVITED`) except the actor is notified, once per change set (not per record), in any session status; the notification is the new `session.record.changed` event, and the system comment "{name} has updated the result" does not emit `session.comment.created`, so nobody is pinged twice. No cooldown of its own: the existing aggregation keeps one unread notification per recipient and session, and further changes only raise its actor count.

### NOTIF-12 · Someone is tagged in a session comment
**Date added:** 2026-11-15
**Status:** `CANDIDATE`
**Source:** CLIENT-GL-50 / SESSION-GL-64 scoping (`/ticket` session) — surfaced, not resolved on the spot; the owner will handle it later.

CLIENT-GL-50 lets a user tag people in a session comment (the text carries `@[Full Name](userId)`). Should a tagged person be notified ("X mentioned you in <session>")? Open: whether the server reads the markup at write time (`createSessionComment`) or the client sends the tagged ids; whether a tagged person who is not a participant yet (requested, invited, a group member) is notified and what tapping it opens; whether a reply tag and a comment tag are the same notice; throttling (many tags in one comment); and how it relates to NOTIF-1 (a new comment already notifies the session's participants, so a tagged participant would get two). CLIENT-GL-50 and SESSION-GL-64 send nothing.

### NOTIF-13 · A user shares a session with a friend
**Date added:** 2026-11-17
**Status:** `DECIDED` (2026-11-17, SESSION-66)
**Source:** the owner's standalone-session list (the "Invite friends" button in the Players header).

Any user picks friends and sends them a standalone session, whatever the session's status and whatever their own participation (**corrected 2026-11-18, CLIENT-SESSION-49, owner:** first only a `JOINED` participant of a `PREPARING` or `SCHEDULED` session). **Decision (owner):** each friend gets a notification, "{name} shared {session} with you" (its own type `session.share.created`, actor = the sharer); clicking it opens the session modal; the friend decides to send a join request or not. It is a share, not an invitation: no participant row, no `INVITED` status, the normal join rules apply (host approval unless auto-approve). Recipients are the sharer's friends; anyone else (owner, 2026-11-18: silently, no error) and people already joined, requested or invited are skipped. **Settled at pickup (2026-11-18, owner):** first reuse of `session.invitation.created` and its text ("invited you to join"); **reversed the same day (CLIENT-SESSION-49, owner):** a share has its own routing key and text, so the feature says "share" from the button to the notification. **Built 2026-11-18 (SESSION-66, corrected by CLIENT-SESSION-49):** `POST /api/sessions/{id}/shares`; a deactivated friend is skipped as well. A group session is shareable by its members with other members of the group (SESSION-GROUP-3, 2026-11-19, owner): the recipients are the group's members instead of the friend list, everything else is the same.

### NOTIF-14 · A group session is created for the members
**Date added:** 2026-11-19
**Status:** `DECIDED` (2026-11-19, SESSION-GROUP-1)
**Source:** the owner's group-session specification ("Custom session ... With all members, all group members will receive notification. With specific, selected members will receive notification").

When a member creates a group session, the audience they chose is told: every other member of the group (default), or only the members they picked. Own type `session.group.created`, actor = the creator, one notification per person; clicking it opens the session. It is a notification, not an invitation: no participant row and no `INVITED` status, every member can still see and join (auto approve is on by default for a group session). Excluded: the creator, deactivated accounts (the new-interaction rule, root `CLAUDE.md` § Account lifecycle), and anyone who is no longer a member of the group. There is no cap on a specific audience. A session generated from a recurrence configuration notifies the configuration's audience the same way, except the owner who is its author (built 2026-11-19, SESSION-GROUP-5). Built 2026-11-19 (SESSION-GROUP-1); the client text is CLIENT-GROUP-SESSION-3.

### NOTIF-15 · A group session is cancelled
**Date added:** 2026-11-19
**Status:** `DECIDED` (2026-11-19, SESSION-GROUP-1)
**Source:** the owner's answer while planning the group sessions ("owner/admin can cancel a regular session -> notify configured members").

A cancel told nobody before. Now cancelling a group session (by its creator while still a member, or by a group owner or admin) notifies its audience (all members, or the chosen ones who are still members) and everyone still `JOINED`, except the person who cancelled. Own type `session.group.cancelled`, actor = who cancelled. Deactivated accounts are skipped. A standalone session's cancel is unchanged (still silent), as are the automatic cancels (a `PREPARING` session whose start passed). The bulk cancel when generation is turned off, a configuration is deleted or the mode is switched (SESSION-GROUP-6) uses the same event. Built 2026-11-19 (SESSION-GROUP-1); the client text is CLIENT-GROUP-SESSION-3.

### NOTIF-16 · A player proposes a game as a ranking game
**Update 2026-11-30 (SESSION-88):** the same event, `session.record.verification_requested`, is also sent when a ranked game is **prepared** (a record logged with `isRanked = true`: the other active named players are asked) and when a proposal **saves the proposer's submitted score** it goes with the usual one-per-player ask; it cannot tell a first ask from a re-ask after an edit (it carries only the session, the record and who asked), so the client text is one sentence for all of them.

**Date added:** 2026-11-23
**Status:** `DECIDED` (2026-11-23, owner, `/feature` statistic and ranking; built by SESSION-72)
**Source:** the owner's answer while planning the statistics ("when a player proposes a game, the other players receive a notification").

When someone proposes a record as a ranking game, every other player named in it who is still active gets a notification (new type `session.record.verification_requested`, three words because the notification queue is bound `session.*.*`; client text and route in CLIENT-SESSION-54), one per player per proposal, and again to the other players when a proposed game is changed (its confirmations went stale); the existing aggregation keeps one unread notification per recipient and session. The proposer is not notified, and a deactivated player is skipped (a new interaction). Not decided: whether a game becoming verified, or a player's confirmation, should notify the proposer (candidate, not built); and the access-request notification of SESSION-74 (to be logged at its pickup). Design: `modules/session/docs/STATISTIC_RANKING_DESIGN.md`.

### NOTIF-17 · A player is tagged in a stats card in group chat
**Date added:** 2026-12-03
**Status:** `OPEN` (owner said "yes, notify", but the mechanism is undecided: CHAT-24)
**Source:** the owner's design discussion of `:h2h @A @B` and `:stats` cards in group chat.

The two players named in a `:h2h @A @B` card (and the player of a `:stats @P` card) should be told. The difficulty: a chat message is sent straight to the chat service, which cannot tell the monolith back (one-way sync), and the monolith only learns that a card was *issued*, not that the message was *sent*. Options in CHAT-24: the monolith creates the message (notification natural), a signed snapshot with no notification in the first version, or a "message sent" event from chat to the monolith (reverses a direction the chat service rules forbid).

### NOTIF-18 · A group member who didn't join is named in a game
**Date added:** 2026-12-05
**Status:** `OPEN` (owner: not in the first version)
**Source:** `/feature` "group session: allow add game for all members, not only joined" (SESSION-94).

A group member who did not join a session can be named in one of its games, which counts in their statistics. Should they be told when the game is saved? The owner chose to add nothing for now. A ranked game already asks every named player to confirm (NOTIF-16), so the gap is normal games.

## SESSION-55 (group seasons, 2026-11-28): candidate triggers, none built
There is no notification feature yet; a season writes only `GROUP_SYSTEM` posts in the group feed (created, started, finalised, cancelled). Candidate notifications for the day it exists:
- a season **started** (to the group's members), and **finalised** (the final board is ready: to the members who played in it);
- a season **cancelled** (to the members, with the reason);
- a session **linked to** or **removed from** a MANUAL season (to the players of that session, whose counters change);
- a comment on a season's thread (to those who commented before it), like a session's thread.

## post-impl B7 (2026-12-07): likes, comments, replies and comment likes on a post
**Status:** `IN PROGRESS` (producer side in B7; the consumer is NTF-9, the session likes SESSION-96, the client text CLIENT-NOTIF-8)
**Source:** `/workon post mvp b7`, owner decisions at pickup.

Who is told, and what the notification does:
- **A post is liked** (`post.like.created`): the post owner, never for one's own like, never for a `GROUP_SYSTEM` post. Aggregated per post: a new like puts the liker first and adds one to the count; taking a like back (`post.like.removed`) takes one off the count without changing the actors or moving the notification, and deletes it at 0. A like notification that was already read becomes unread again and moves to the top.
- **A root comment is written** (`post.comment.created`): the post owner and every earlier commenter on the post (roots and replies, system entries excluded), minus the commenter. The audience is resolved when the notification module consumes the event (`PostService.getDistinctCommenterIds`).
- **A reply is written** (`post.comment.replied`): the parent comment's author and the post owner, minus the replier, not the whole thread. A reply is not also a `post.comment.created`.
- **A comment is liked** (`post.comment_like.created` / `post.comment_like.removed`): the comment's author, same like rules as a post like.
- Comment and reply notifications aggregate like the session ones: reading one closes the group and the next event starts a new row.
- A deactivated recipient is not notified (a notification reaches the person: CLAUDE.md § Account lifecycle).
- **A session is liked** (`session.like.created` / `session.like.removed`, SESSION-96): the session's creator, same like rules as a post like (one notification per session, the count goes up and down, a read one is reopened); not the creator's own like. **A session comment is liked** (`session.comment_like.created` / `.removed`): the comment's author. Both are written by session-impl.
- Not notified: a like or comment on a season thread; a like or comment on a session thread through post-impl (the session side writes its own events: SESSION-96, `session.comment.created` already exists for comments); a comment or post that is deleted afterwards does not recall a notification already sent.

## SESSION-99 (group session Done and Re-open, 2026-12-09): candidate triggers, none built
**Status:** `OPEN` (not decided at filing)
**Source:** `/ticket` session "Group session: owner/admin can mark session Done ... Re-open" (SESSION-99, client pair CLIENT-SESSION-76).

There is no notification feature yet; the session thread gets a system comment on each action. Candidate notifications for the day it exists:
- a session marked **Done** (to the players of the session, whose statistics now count and whose records are locked);
- a session **re-opened** (to the players: their counted statistics were taken back and the records can change again).
Open: whether either tells only the players or every member of the group, and whether a Re-open after a long time (past the 24-hour guard) deserves a different text.

## Group fund (planned 2026-12-09, B31 builds it, client text CLIENT-GROUP-FUND-3)
**Status:** `BUILT` (B31, 2026-12-11): server side done, client text is CLIENT-GROUP-FUND-3
**Source:** `/feature` session "group fund", design in `modules/social/group-impl/docs/GROUP_FUND_DESIGN.md`.

Every step of a fund task tells the **other person** (no limit, remind included): a task **assigned** (an InFlow to its assignee), **done** or **declined** (to the author), **verified** (to the assignee, the author when a member verifies their own request), **rejected** and **cancelled** (to the other party), **reminded** (to the assignee: the Treasurer for a member's request). A deactivated recipient is not notified. Decided at the B31 pickup (owner, 2026-12-11): an **author edit tells nobody** (owner, 2026-12-11: first decided to notify, then reversed; the amount and the message are instead frozen once the task is no longer `OPEN`), a **Treasurer change** tells the new Treasurer with one `transferred` event carrying the count of tasks that moved (`OPEN`, `DONE` and `DECLINED`), and tells nobody else; **added 2026-12-11 (owner, at the CLIENT-GROUP-FUND-1 review)**: the new Treasurer is also told when they are made Treasurer and nothing moved, and on the group fund's first enable: one `group.fund.treasurer.assigned` event, never a second message next to `transferred`, never to the actor; a member whose task moved gets nothing (their task keeps its meaning). A member's own request to the fund also sends `assigned` (to the Treasurer). The recipient is always the other party of the actor; nothing is sent to a person for their own action, so a self task and a direct expense send nothing. The bell points at the group (`entityType` GROUP), one row per group and type.

**Added 2026-12-12 (CLIENT-GROUP-FUND-2):** a member's **contribution** (`POST /fund/contributions`) sends `group.fund.task.assigned` to the Treasurer (the member is the author); the Treasurer's verify sends `verified`, a decline `declined`, the member's accept of a decline `cancelled`, and sending it back `rejected`. A verify of a declined task by its author now sends `cancelled` (the task ends `CANCELLED`, no money). A Treasurer's own task (done, declined) notifies nobody. The client text for the contribution case ("{user} made a contribution") belongs to CLIENT-GROUP-FUND-3.

**Follow-up filed 2026-12-12 (B32 + CLIENT-GROUP-FUND-5):** the fund task keys are recorded on the group and merge tasks, so a click opens only the Fund tab; one notification per task, opening and highlighting the task, is the follow-up.

## Group join requests and invitations (built 2026-12-11, group-impl B21, client text CLIENT-GROUP-NOTIF-1)
**Status:** `BUILT` (server side): the eight keys below are written to the group outbox and recorded as notifications on `GROUP` + the group id (one row per recipient, type and group, aggregating). Client text and click targets: CLIENT-GROUP-NOTIF-1.
**Source:** the B21 ticket (filed 2026-08-16 from the notification-module vision session), scope locked at the 2026-12-11 pickup.

| Key | To | When |
|---|---|---|
| `group.join_request.created` | owner and every admin | someone asks to join |
| `group.join_request.approved` | the requester | accepted by a reviewer, or automatically (an invitation or an approval met the request) |
| `group.join_request.rejected` | the requester | declined |
| `group.invitation.created` | the invitee | the invitation becomes `pending_user` (an owner or admin invited, an admin added them, or an approval) |
| `group.invitation.pending_approval` | owner and every admin | a member's invitation waits for approval (new key, not in the original ticket) |
| `group.invitation.accepted` | every inviter | the invitee joined (also when their own join request met the invitation) |
| `group.invitation.declined` | every inviter | the invitee said no; their reason is the notification message |
| `group.invitation.declined_by_owner` | every inviter | an owner or admin declined before it reached the invitee (new key) |

Not notified, on purpose: cancelling a request or an invitation, a second member inviting someone already invited, the actor's own action, removal, leave, role change, ownership transfer. Open: whether a removal or a role change should tell the member (not decided; add a row here when it is).

## SESSION-104 (owner/admin puts a group member in or out of a session, 2026-12-15): candidate triggers, none built
**Status:** `OPEN` (decided at pickup: no new notification in this ticket)
**Source:** `/workon session mvp session-104` (`PUT /api/sessions/{id}/participants/{userId}`, API only).

The call runs the member's own join and leave steps, so the other JOINED participants get the usual `session.participant.joined` / `session.participant.left` notification and the thread gets the usual system comment, both naming the member (the member is the event's actor, as when a request is approved). Candidate notifications for the day it exists:
- the **member put IN** by an owner or admin ("{admin} added you to {session}"): today the member is the event's actor, so the fan-out leaves them out and they are not told;
- the **member put OUT** ("{admin} took you off {session}"), same reason;
- a member whose pending **request was answered by an IN** (the "your request was approved" message that approving normally sends is not sent).
Open: whether these need their own keys (three words, `session.*.*`) carrying the admin as the actor, so the text can say who did it; and whether the thread's system comment should say "added by {admin}" instead of "{member} joined".

## SESSION-105 (group leaderboard reset, 2026-12-18): candidate triggers, none built
**Status:** `OPEN`
**Source:** `/ticket session` (owner request).

The reset writes a group system post only. Open: whether the group's members should be notified when an owner or admin sets, changes or clears the leaderboard reset date ("{admin} restarted the {group} leaderboard from {date}"), and whether a member whose rank changed by it should hear of it. Not decided; the ticket builds no notification.

## B37 (group fund payment details, 2026-12-23): candidate trigger, none built
**Status:** `OPEN`
**Source:** `/feature group` (owner request: the Treasurer sets a bank QR and account information).

B37 writes no notification. Open: whether the group's members should be told when the Treasurer sets, changes or removes the payment details ("{treasurer} updated the group fund's payment details"), especially when the account or QR changes, since a member may transfer to the old one. Related: the details stay when the Treasurer changes, and the client warns instead (CLIENT-GROUP-FUND-6). Design: `modules/social/group-impl/docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`.

### NOTIF-19 · A newly scheduled public session matches a player's reminder
**Date added:** 2026-12-23
**Status:** `BUILT` (server, SESSION-111, 2026-12-24); client text CLIENT-SESSION-84 open
**Source:** `/feature session` (owner request: a player adds a reminder for a place and a time).

When a public session becomes `SCHEDULED` (created, or moved out of `PREPARING`), each player with a matching reminder (same sport; a saved venue or the player's profile region; a local date; a window, before or after time, read in the session location's timezone) is told, own type `session.reminder.matched`, actor = the host, clicking it opens the session. Excluded: the host, deactivated accounts (new-interaction rule), private sessions and group sessions (a group session is never public today; the matcher does not ask whether a session is standalone, so a public group session is covered as soon as its generator publishes the trigger). A reminder created after the session became `SCHEDULED` never matches it. One notification per player however many reminders match. Best effort: after-commit and not retried, a lost one is accepted (as SESSION-100). Tickets: SESSION-110 (reminders), SESSION-111 (matching), CLIENT-SESSION-84, CLIENT-SESSION-85. Related candidate: NOTIF-6 (matching by sport-profile attributes) stays open and separate.

### NOTIF-20 · Which notifications also go out as a web push
**Date added:** 2026-12-26
**Status:** `DECIDED` (owner, 2026-12-27)
**Source:** `/ticket client` (owner request: build the PWA app version, CLIENT-PWA-2 and NTF-10).

Once a browser can receive web push (NTF-10), which of the existing in-app notifications should also push: all of them, only direct ones (a friend request, a join request answered, a session starting), or none until the user opts in per type. Open: whether a push is sent while the user has the app open, and whether likes and comment aggregates ever push.

**Owner decision (2026-12-27):** every in-app notification also pushes, likes and comment aggregates included; no per-type opt-in in this chain. A push is not sent while the user has the app open (the bell and socket already show it).

### SESSION-114 · Should an invited or requesting person hear that a standalone session was cancelled
**Date added:** 2026-12-29
**Status:** `OPEN`
**Source:** `/ticket session` (owner: the host of a standalone session can cancel it while nobody else has joined, SESSION-114).

A standalone cancel notifies nobody today, and SESSION-114 keeps that. Only `JOINED` players block the cancel; people holding an `INVITED` or `REQUESTED` row on the session do not, so they can be left with a row on a cancelled session and no word. Open: whether they should get a notification (such as "{host} cancelled {session}"), whether the invitation or request row should be closed at the same time, and whether the same applies to a group session's pending rows (a group cancel already tells the audience and the players, SESSION-GROUP-1).
