# B29 · Group fund: settings and data model — implementation summary

Ticket: [B29](B29_GROUP_FUND_SETTINGS_AND_DATA_MODEL.md). Design: [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md). Done 2026-12-10 (server only; the tasks are B30, notifications B31, the client CLIENT-GROUP-FUND-1 to 3). **Review gate: stop and review the data model with the owner before B30.**

## Approved design (restated)

- **V128** adds `group_funds` (one row per group, `group_id` unique, `enabled`, `treasurer_id`, `currency` frozen at `'VND'`, `opening_balance`, the stored `balance`) and `group_fund_tasks` (every column of the design, the kind, status, amount and direct-expense checks, the three indexes). No foreign keys. Additive.
- `GroupFundService` (api) / `GroupFundServiceImpl` and `GroupFundController` at `/api/groups/{groupId}/fund`; `GroupServiceImpl` only gains the guard call:
  - `GET /` state for any member (`setUp, enabled, treasurerId, treasurerName, currency, openingBalance, balance, ownerOrAdmin, treasurer`); a plain member sees only `enabled = false` for a disabled fund.
  - `PUT /` on/off. The **first** enable (owner or admin) needs `treasurerId` (an active member), takes an optional `openingBalance` (0 to 10^12) which becomes the stored `balance`. Later switches are owner or admin, keep the Treasurer, the balance and every task, and ignore `treasurerId` and `openingBalance`.
  - `PUT /treasurer` owner or admin, any time (also for a deactivated Treasurer): the new one must be an active member; the old Treasurer's `OPEN` and `DONE` tasks move (InFlows they authored, OutFlow requests assigned to them) in the same transaction.
  - `requireMemberMayLeave` in `leaveMember` and `removeMember`: refuses the Treasurer and a member with an `OPEN` or `DONE` task as author or assignee (a disabled fund still counts).
- Errors: `GROUP_FUND_TREASURER_CANNOT_LEAVE`, `GROUP_FUND_TREASURER_CANNOT_BE_REMOVED`, `GROUP_FUND_MEMBER_HAS_OPEN_TASKS`, `GROUP_FUND_NOT_SET_UP` (409), `GROUP_FUND_TREASURER_REQUIRED` (400); a Treasurer who is not an active member is `GROUP_MEMBER_NOT_FOUND` (404). 404 `GROUP_NOT_FOUND` is checked before any 403.

## Design review answers

- **Tables:** `group_funds` is written by the owner's settings calls and by B30's balance update, read by every member, locked on its own, so it is a table and not columns on the hot `groups` row. `group_fund_tasks` is queried by assignee, author, group and status; rows are never deleted (money records), so no retention rule.
- **Statuses:** the five of the design; only `OPEN` and `DONE` block leaving. B29 writes none.
- **Async work:** none (B31).
- **Two at once:** "make X Treasurer" and "X leaves" lock **X's `group_members` row** (`FOR UPDATE`) before reading anything, so they run one after the other and the second sees the first one's result (X left: the change is a 404; X became Treasurer: the leave is a 409). The Treasurer change also locks the fund row (so two owner calls cannot interleave), always member row first. The first enable locks the group's settings row (the lock `enforceMemberCapacity` uses) so two first enables cannot both create the row. `group_id` unique is the last line.
- **Failure and visibility:** every refusal is a stable error code; the Treasurer change logs the old and new ids and how many tasks moved.

## Decisions during the work

- **Lock the member row, not the `groups` row** (owner's question, 2026-12-10): finer, and serialises exactly the conflicting pair; leaves of different members never wait on each other.
- **Admins have every fund setting the owner has** (owner, 2026-12-10, after first choosing owner-only for the first enable and the Treasurer change): first enable, on/off and the Treasurer change are all owner or admin, one error code (`GROUP_ADMIN_REQUIRED`) for anyone else.
- **Author equal to assignee is valid, also after a Treasurer change** (owner, 2026-12-10): the migration does not special-case a task the new Treasurer already holds; noted as a Delta on B30.
- A composite foreign key `group_funds(group_id, treasurer_id)` to `group_members` was considered instead of the lock and rejected: it makes every removal path depend on the constraint and complicates ownership transfer.
- `GroupFundServiceImpl` uses repositories, not `GroupService`, because `GroupServiceImpl` calls it (a back-dependency would be a cycle). `group_funds.balance`, `currency` and `opening_balance` are `updatable = false` on the entity: B30 moves the balance only by an atomic SQL update.
- The `show_transactions` setting named in the design does not exist in the code, so there was nothing to remove.
- **Diverged while building:** the first JPQL assigned `CURRENT_TIMESTAMP` to an `Instant` field, which Hibernate 6 refuses at startup. Every Spock spec was green; only the real `@SpringBootTest` context caught it. The `updated_at` value is now a parameter.

## Contract census

- `leaveMember` and `removeMember` gain refusals (409). Backend callers: `GroupService`, `GroupController`, `GroupServiceImpl` only. Client consumers `useLeaveGroup` and the members tab removal show them unlocalised: **deferred to CLIENT-GROUP-FUND-3** (filed; extended with the exact codes). Settings-screen codes: CLIENT-GROUP-FUND-1 (filed; extended with the response shape). The fund endpoints are new, no consumer yet.
- `GroupServiceImpl`'s constructor gains a parameter: the only constructor call outside Spring is `GroupServiceImplSpec` (updated).

## Tests

- `GroupFundServiceImplSpec` (Spock, 26 cases): state shapes and the disabled-fund hiding, the first-enable rules, owner or admin switching and Treasurer change, the Treasurer change and its migration calls, the leave guard.
- `GroupServiceImplSpec`: +4 cases (the guard runs before the delete as a leave or a removal, and a refusal keeps the member).
- **IT changes** (`server/src/test/java/com/sportconnect/integration/GroupFundIntegrationTest.java`, new, 20 cases; `server/src/test/resources/schema.sql` gains `group_funds` and `group_fund_tasks`): 404 before 403 for every endpoint, non-member and unauthenticated, owner-only first enable, admin switching, a plain member never sees a disabled fund, the Treasurer rules and error codes, the migration over eleven seeded task rows (what moves and what must not), a replaced deactivated Treasurer, the author-equals-assignee case, both leave and remove guards (Treasurer, open and done tasks as author or assignee, final tasks do not block, no fund changes nothing), and a **two-thread race** (25 rounds, `CyclicBarrier`) between "make X Treasurer" and "X leaves" asserting the Treasurer is always a member.
- **Mutation checks** (each reverted): without the member-row lock the race test fails; `DONE` removed from the blocking statuses fails two ITs; the owner-or-admin check on the Treasurer change removed fails an IT; the task move skipped fails two ITs.
- **V128 on PostgreSQL** (dev database, one rolled-back transaction): both tables and three indexes create; the duplicate group, a negative opening balance, a direct expense without a message or not verified, and an amount of 0 are each refused; the boundary amount 10^12 passes; nothing left behind.
- **Not proven:** PostgreSQL's own row-lock behaviour under the race and two real instances (H2 and one JVM ran the race). The application was not started against the dev database.

**Full suites (2026-12-10):** `:modules:social:group-impl:test` green; `:server:test` green, 99 classes, 1,360 tests, 0 failures. No client change, so no e2e and no baseline: **Visual-regression expectation: no client change.**
