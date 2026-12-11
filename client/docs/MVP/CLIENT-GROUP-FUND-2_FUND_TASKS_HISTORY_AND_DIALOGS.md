# CLIENT-GROUP-FUND-2 · Group fund: tasks, history and dialogs

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B30 (group-impl), CLIENT-GROUP-FUND-1
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). Design: [`GROUP_FUND_DESIGN.md`](../../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md).

The Fund tab's content for an enabled fund: the balance and the **history** (verified entries, every member, paged, shows who, amount, message and date; a verified decline is marked "no money"); the Treasurer's dialogs (create an InFlow: a member multi-select that can include themself, amount, optional message, deadline prefilled with the end of the current month; record an expense with a required message); the member's request dialog (amount, optional message, deadline; the assignee is the Treasurer and is shown, not chosen); two collapsible sections **"Your tasks"** (I am the assignee: mark done, decline, with an optional message) and **"Your requests"** (I am the author: edit while open, remind, cancel with an optional message, verify after done or declined with a message, reject), each with a status filter (open and done by default). Actions in a three-dot row menu with icon and label, like CLIENT-SESSION-79. Disabled fund: nothing here (the tab shows the note, CLIENT-GROUP-FUND-1). en and vi copy for every string and for every `GROUP_FUND_*` code B30 returns; hand-mirrored task, kind and action enums (CLIENT-NOTIF-4).

**Out of scope:** notifications (CLIENT-GROUP-FUND-3), receipts, export, split options, an owner-wide view of other people's tasks (a task is visible only to its author and assignee).

**Tests:** Vitest for each dialog's validation (amount range, required expense message, the Treasurer in the InFlow list) and each row's actions per role and status; a Playwright flow with MSW for a full cycle (request, done, verify) and the filters; mutation checks; update `client/docs/E2E_OVERVIEW.md`; visual baselines derived at pickup.

## Delta from B30 (2026-12-11): the real contract

Endpoints under `/api/groups/{groupId}/fund`, all wrapped in `ApiResponse<T>`; a task is visible only to its author and assignee.

- `POST /inflows` (Treasurer) `{assigneeIds: uuid[], amount, message?, deadline?}` -> 201, `GroupFundTask[]`; `POST /outflows` (any member) `{amount, message?, deadline?}` -> 201 `GroupFundTask`; `POST /expenses` (Treasurer) `{amount, message}` -> 201 `GroupFundTask` (`status VERIFIED`, `direct true`).
- `POST /tasks/{id}/done|decline|verify|reject|cancel` with an optional body `{comment?}`; `POST /tasks/{id}/remind` (no body, a checked no-op until B31); `PUT /tasks/{id}` `{amount?, message?, deadline?}` (a null field is left alone). All return the updated `GroupFundTask`.
- `GET /tasks?as=assignee|author&status=OPEN&status=DONE&page=&size=` -> `Page<GroupFundTask>` (default `as=assignee`, default statuses OPEN and DONE, newest first, size at most 50); `GET /history?page=&size=` -> `Page<{id, kind, amount, message, authorId, authorName, assigneeId, assigneeName, direct, counted, verifiedAt}>` (`counted=false` is the "no money" mark; `assigneeId` is null for a direct expense).
- `GroupFundTask`: `{id, kind IN|OUT, status OPEN|DONE|DECLINED|VERIFIED|CANCELLED, amount, message, deadline (instant), authorId, authorName, assigneeId, assigneeName, authorAction, authorComment, assigneeAction, assigneeComment, direct, verifiedAt, createdAt, updatedAt, actions[]}`. **Render the buttons from `actions`** (`DONE, DECLINE, VERIFY, REJECT, CANCEL, REMIND, EDIT`), computed on the server for the caller, instead of re-deriving the rules. `assigneeAction` is `DONE|DECLINED`; `authorAction` is `VERIFIED|ACCEPTED|REJECTED|CANCELLED` (`ACCEPTED` = a declined task the author verified, no money).
- The deadline defaults to the end of the month in Vietnam when omitted; send an instant (ISO-8601 UTC). A past deadline is refused.
- Error codes needing en/vi copy (`errors:codes`): `GROUP_FUND_NOT_ENABLED`, `GROUP_FUND_TASK_NOT_FOUND`, `GROUP_FUND_TASK_FORBIDDEN`, `GROUP_FUND_TASK_ACTION_FORBIDDEN`, `GROUP_FUND_NOT_TREASURER`, `GROUP_FUND_TASK_STATE_CHANGED` (reload the task), `GROUP_FUND_TREASURER_INACTIVE`, `GROUP_FUND_REMIND_NOT_ALLOWED`, `GROUP_FUND_ASSIGNEE_INVALID` (param `userIds`), `GROUP_FUND_DEADLINE_IN_PAST`, `GROUP_FUND_MESSAGE_REQUIRED`, `GROUP_FUND_FILTER_INVALID`.
