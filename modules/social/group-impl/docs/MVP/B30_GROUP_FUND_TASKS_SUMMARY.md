# B30 · Group fund: tasks — implementation summary

Ticket: [B30](B30_GROUP_FUND_TASKS.md). Design: [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md). Done 2026-12-11, server only (client: CLIENT-GROUP-FUND-2, which now carries the real contract as a Delta; notifications: B31).

## Approved design (restated)

- No migration: V128 (B29) already holds `group_funds` and `group_fund_tasks`.
- Endpoints under `/api/groups/{groupId}/fund`: `POST /inflows` (Treasurer, one `OPEN` task per assignee, the Treasurer may be one), `POST /outflows` (any member, assignee = Treasurer), `POST /expenses` (Treasurer, `VERIFIED` + `is_direct`, message required), `POST /tasks/{id}/{done|decline|verify|reject|cancel|remind}`, `PUT /tasks/{id}` (author edit), `GET /tasks?as=assignee|author&status=`, `GET /history`.
- Transitions: assignee `OPEN` to `DONE` or `DECLINED`; author verifies from `DONE`, `DECLINED`, or `OPEN` (InFlow, or author = assignee); author rejects `DONE`/`DECLINED` to `OPEN` (the assignee's last action and comment stay); author cancels from `OPEN`/`DONE`/`DECLINED`; edit in any non-final status (a new amount or deadline on `DONE`/`DECLINED` resets to `OPEN` and clears the assignee's action and comment; a message-only edit keeps the status). Remind: author while `OPEN`, assignee while `DONE`, never when author = assignee; a checked no-op until B31.
- **Money rule:** the balance moves on the status a verify starts from: `OPEN` or `DONE` to `VERIFIED` moves it (InFlow +amount, OutFlow -amount), `DECLINED` to `VERIFIED` moves none (stored `author_action = ACCEPTED`). `balance = opening + sum of counted entries`.
- Rules live in the pure `GroupFundTaskRules`; availability/visibility in `GroupFundTaskGate` (`ResourceGate`): available = active group and enabled fund (404), visible = author or assignee (403; an owner or admin who is neither sees nothing).
- Error codes (all in `documentation/md/ERROR_CODES.md`): `GROUP_FUND_NOT_ENABLED`, `_TASK_NOT_FOUND`, `_TASK_FORBIDDEN`, `_TASK_ACTION_FORBIDDEN`, `_NOT_TREASURER`, `_TASK_STATE_CHANGED`, `_TREASURER_INACTIVE`, `_REMIND_NOT_ALLOWED`, `_ASSIGNEE_INVALID`, `_DEADLINE_IN_PAST`, `_MESSAGE_REQUIRED`, `_FILTER_INVALID`.

## Design review answers

- **Table or column:** no new table.
- **Statuses:** `OPEN` (waiting for the assignee), `DONE` (assignee says done), `DECLINED` (assignee says no), `VERIFIED` (final, counted or accepted-decline), `CANCELLED` (final). Only `VERIFIED` and `CANCELLED` are final; `DONE`/`DECLINED` can return to `OPEN`.
- **Async work:** none (B31).
- **Two at once:** every transition is one compare-and-set native update (`WHERE status = :expected AND actor's party AND fund enabled`, the verify also `amount = :amount AND assignee_id = :assignee`); the loser updates 0 rows and gets `409 GROUP_FUND_TASK_STATE_CHANGED`. The balance is `balance = balance + :delta` in the same transaction as the winning status update, never read-modify-write. The SQL is a constant on the repository so the PostgreSQL test runs the same text.
- **Identity and time:** the deadline is an instant; the default is 23:59:59.999 on the last day of the current month in `Asia/Ho_Chi_Minh` (a UTC-late-evening case is tested).
- **Failure and visibility:** every refusal is a coded error; each action logs the task, actor and balance delta.
- **What the tests can prove:** see below.

## What was built

`GroupFundTaskService` (api) with 7 request/response DTOs; `GroupFundTaskServiceImpl`; `GroupFundTaskRules`; `GroupFundTaskGate`; `GroupFundTaskController`; repository SQL constants plus `findAssignedTo`, `findAuthoredBy`, `findHistory` (a `GroupFundHistoryRow` projection, only the columns shown), `GroupFundRepository.addToBalance` / `existsByGroupIdAndEnabledTrue`, `GroupMemberRepository.findMemberUserIds`. No N+1: assignees are checked with one member query and one `getActiveUserIds`; every page and history does one `getUserSummariesByIds` for all names (display lookup, deactivated people keep their names).

## Decisions and divergences

- **`ACKNOWLEDGED` became `ACCEPTED`.** The plan named the stored author action for a verified decline `ACKNOWLEDGED`; V128's `author_action` is `VARCHAR(10)` and the first IT run failed with "value too long". V128 is already applied in dev databases, so the value was shortened instead of editing the migration. Nothing outside this ticket used the old word.
- A Treasurer change moving a task so that author = assignee is valid and verifies from `OPEN`.
- The response carries a server-computed `actions` list so the client does not re-derive the rules.
- A task created for a member removed at the same moment is a benign race (the member-leave guard covers `OPEN`/`DONE` tasks that exist when it runs): not closed here.

## Tests

- `GroupFundTaskRulesSpec` (Spock): the status x party table for an InFlow, OutFlow-from-`OPEN`, self tasks, balance delta and stored action per kind and status, `counted`, the default deadline at month and year boundaries.
- `GroupFundTaskIntegrationTest` (26, H2, real pipeline): creation and roles, invalid assignees, past deadline, deactivated Treasurer, direct expense, InFlow and OutFlow money, declined-then-verified, self task, a mixed sequence proving `balance = opening + counted` (also rebuilt from `/history`), party rules, visibility (owner/admin/other member see nothing), another group's task, disabled fund refusing every read and write, non-member and inactive group, reject keeps the assignee's action, cancel, edit reset rule, edit deadline, remind rules, list filters and paging, and three two-thread races (two verifies, verify vs cancel, verify vs amount edit).
- `GroupFundTaskPostgresRaceTest` (5, real PostgreSQL via Testcontainers, the real V128 and the exact SQL constants, 40 rounds each): two verifies count once, verify vs cancel, verify vs amount edit from `DONE`, verify vs amount edit from `OPEN`, done vs cancel, and a disabled fund refusing the balance and status updates.
- **Mutation checks (9, all killed):** verify ignoring the expected status; verify ignoring the amount it read (first survived, because every race used `DONE`, where the status guard already covers an edit; the `OPEN` race test was added and kills it); declined task moving money; visibility open to everyone; an OutFlow verifiable from `OPEN`; direct expense not lowering the balance; disabled fund still accepted by the compare-and-set; amount edit on `DONE` not resetting; reject clearing the assignee's action.
- `:modules:social:group-impl:test` and the full `:server:test` are green.

## Not run

Two real server instances (only two threads in one JVM on H2, and two connections racing on a real PostgreSQL); the benign race above; notifications (B31); the client (CLIENT-GROUP-FUND-2 and -3).

## Delta from B31 (2026-12-11, owner)
The edit rule above (any non-final status; a new amount or deadline on `DONE`/`DECLINED` resets the task) is replaced: the amount and the message change only while `OPEN` (`409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED`), the deadline in any non-final status with no reset. The compare-and-set SQL lost its reset columns; the PostgreSQL test "verify vs amount edit from `DONE`" became "verify vs deadline edit of a `DONE` task" (the amount stays what the assignee answered to). One window remains by design: an assignee who marks a task done from a stale screen while the author edits the amount at the same moment.
