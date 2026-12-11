# CLIENT-GROUP-FUND-3 · Group fund: notification text and the leave and remove errors

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B31 (group-impl) and B29 (the two refusals)
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md). This is the consumer B29 deferred in its API-contract census.

Render the `group.fund.task.*` notification types (assigned, done, declined, verified, rejected, cancelled, reminded, transferred) **and `group.fund.treasurer.assigned` (added 2026-12-11 with the server change below: "{actor} made you the Treasurer", on the group, no count)** in the notification list with a text that names the person, the amount and the action, and the click opens the Fund tab (CLIENT-NOTIF-4: a new type must never fall back to "You have a new notification"); en and vi. Show the two new refusals of `leaveMember` and `removeMember` in the leave dialog (`useLeaveGroup`) and the members tab removal: `GROUP_FUND_TREASURER_CANNOT_LEAVE` / removed and `GROUP_FUND_MEMBER_HAS_OPEN_TASKS`, with `errors:codes` copy in en and vi (add the I18N-4 census row).

**Out of scope:** the fund screens (CLIENT-GROUP-FUND-1 and 2), push or email.

**Tests:** Vitest for each notification type's text in both languages and for the two errors in both dialogs; a mutation check; scoped e2e with MSW; update `client/docs/E2E_OVERVIEW.md`; visual baselines derived at pickup.

**Delta from B29 (2026-12-10):** the exact codes are `GROUP_FUND_TREASURER_CANNOT_LEAVE` (leave), `GROUP_FUND_TREASURER_CANNOT_BE_REMOVED` (removal) and `GROUP_FUND_MEMBER_HAS_OPEN_TASKS` (both), all `409`, returned by `DELETE /api/groups/{id}/leave` and `DELETE /api/groups/{id}/members/{userId}` only for a group whose fund is set up (a disabled fund still counts). The members-tab removal and `useLeaveGroup` show them unlocalised until this ticket. The Settings-screen codes (`GROUP_FUND_TREASURER_REQUIRED`, `GROUP_FUND_NOT_SET_UP`) belong to CLIENT-GROUP-FUND-1.

**Delta from B31 (2026-12-11):** the server writes **eight** types, not seven: `group.fund.task.{assigned,done,declined,verified,rejected,cancelled,reminded,transferred}` (add `transferred` to the `NotificationType` union, `getNotificationText` and the en/vi copy). Every one has `entityType` `GROUP` and `entityId` the group id (not the task id): the click opens that group's Fund tab, and several events of one type in one group aggregate into one row (the actors list and `actorCount` tell "A and 2 others"). There is no title and no message. The actor is the person who acted; the recipient is always the other party of the task. There is **no** `edited` notification (owner, 2026-12-11: an edit tells nobody). `transferred` goes to the new Treasurer only (the old Treasurer and the members get nothing). `reminded` is sent by either party (the author reminds an `OPEN` task, the assignee a `DONE` one). The new Treasurer's `transferred` text cannot say how many tasks moved (the row has no count): say "tasks were handed over to you" and open the Fund tab.
