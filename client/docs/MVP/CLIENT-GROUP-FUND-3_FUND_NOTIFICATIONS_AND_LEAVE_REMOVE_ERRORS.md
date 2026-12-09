# CLIENT-GROUP-FUND-3 · Group fund: notification text and the leave and remove errors

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B31 (group-impl) and B29 (the two refusals)
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md). This is the consumer B29 deferred in its API-contract census.

Render the `group.fund.task.*` notification types (assigned, done, declined, verified, rejected, cancelled, reminded) in the notification list with a text that names the person, the amount and the action, and the click opens the Fund tab (CLIENT-NOTIF-4: a new type must never fall back to "You have a new notification"); en and vi. Show the two new refusals of `leaveMember` and `removeMember` in the leave dialog (`useLeaveGroup`) and the members tab removal: `GROUP_FUND_TREASURER_CANNOT_LEAVE` / removed and `GROUP_FUND_MEMBER_HAS_OPEN_TASKS`, with `errors:codes` copy in en and vi (add the I18N-4 census row).

**Out of scope:** the fund screens (CLIENT-GROUP-FUND-1 and 2), push or email.

**Tests:** Vitest for each notification type's text in both languages and for the two errors in both dialogs; a mutation check; scoped e2e with MSW; update `client/docs/E2E_OVERVIEW.md`; visual baselines derived at pickup.
