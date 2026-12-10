# B29 · Group fund: settings and data model

**Status:** `DONE` (2026-12-10)
**Summary:** [B29_GROUP_FUND_SETTINGS_AND_DATA_MODEL_SUMMARY.md](B29_GROUP_FUND_SETTINGS_AND_DATA_MODEL_SUMMARY.md)
**Type:** New Feature
**Depends on:** none. Followed by B30 (tasks) and B31 (notifications). **Review gate:** stop and review with the owner after this ticket, before B30 builds on the data model.
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). The approved design is [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md).

## What it does

The server half of the group fund's foundation. A migration (additive, next free `V` number) creates `group_funds` (one row per group: `group_id` unique, `enabled`, `treasurer_id`, `currency` frozen at `'VND'`, `opening_balance`, the stored `balance`, timestamps) and `group_fund_tasks` (kind IN/OUT, author, assignee, amount, message, deadline as an instant (`TIMESTAMPTZ`, owner 2026-12-10: was a `DATE`), status, the two action and comment pairs, `is_direct`, `verified_at`, with the check constraint and indexes of the design); the task logic itself is B30. A new `GroupFundService` (not added to the 2,111-line `GroupServiceImpl`) and `GroupFundController` under `/api/groups/{groupId}/fund` give:

- `GET /` the state: enabled, Treasurer, currency, balance, and the caller's flags (is owner or admin, is Treasurer).
- `PUT /` enable or disable (owner or admin). The **first** enable (also owner or admin; owner decision 2026-12-10) takes `treasurerId` (a member) and an optional `openingBalance` (sets `balance`); re-enabling keeps the Treasurer and the balance; disabling keeps everything and no task can be advanced (B30 reads `enabled`).
- `PUT /treasurer` (owner or admin, at any time, also when the current Treasurer is deactivated): changes the Treasurer and, in the same transaction, moves every `OPEN` and `DONE` task of the old Treasurer (author of an InFlow, assignee of an OutFlow) to the new one, last-action columns kept.
- Guards in `leaveMember` and `removeMember`: the Treasurer is refused (`GROUP_FUND_TREASURER_CANNOT_LEAVE` / removed) and a member with an `OPEN` or `DONE` task as author or assignee is refused (`GROUP_FUND_MEMBER_HAS_OPEN_TASKS`), both coded 409 like the other state conflicts.

**API-contract census** (`leaveMember` and `removeMember` gain two new refusals): backend callers are `GroupService` (api), `GroupController` and `GroupServiceImpl` only, no other module; client consumers are `useLeaveGroup` (feed hooks) and the members tab removal, both of which would show an unlocalised error: **deferred to CLIENT-GROUP-FUND-3** (filed). The fund endpoints are new, so no consumer yet.

**Account lifecycle:** every endpoint refuses a deactivated caller and an inactive group; a deactivated Treasurer is replaced through `PUT /treasurer`.

**Out of scope:** the tasks (B30), notifications (B31), the client (CLIENT-GROUP-FUND-1 to 3), per-country currency, deleting a group with a non-zero fund.

**Tests:** Spock for the service; real ITs in `server/src/test/java/com/sportconnect/integration/` for the authorization boundary (owner and admin may enable, disable and change the Treasurer, a member and a non-member refused, 404 before 403), the Treasurer change with its migration (rows inserted directly), and the two leave and remove guards through the real pipeline; add the new tables to the H2 `schema.sql` mirror; add the `GROUP_FUND_*` rows to `ERROR_CODES.md`. Release notes: `SERVER.md` (the migration applies at start-up).
