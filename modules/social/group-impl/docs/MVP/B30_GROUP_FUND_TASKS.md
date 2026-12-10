# B30 · Group fund: tasks

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B29
**Filed:** 2026-12-09, from the `/feature` session "group fund" (chain in `documentation/md/NEXT_TOPICS.md` § Group fund). The approved design is [`GROUP_FUND_DESIGN.md`](../GROUP_FUND_DESIGN.md).

## What it does

The fund's money flow, on the tables of B29. Endpoints under `/api/groups/{groupId}/fund`, all authenticated:

- `POST /inflows` (Treasurer only): a list of assignees (members, active only, `getActiveUserIds`), one task each with the same `amount`, an optional message and a deadline (default: end of the current month in `Asia/Ho_Chi_Minh`). The Treasurer may be in the list: that row is created `VERIFIED` and `is_direct`.
- `POST /outflows` (any member): a request, the assignee is the Treasurer.
- `POST /expenses` (Treasurer only): a direct expense, `VERIFIED` on creation, no assignee, a message is required.
- `POST /tasks/{id}/{done|decline|verify|reject|cancel|remind}` and `PUT /tasks/{id}` (edit amount, message and deadline in any non-final status; see the Delta below for the reset rule), with the rules of the design: assignee marks `DONE` or `DECLINED`; the author verifies (from `DONE`, or an InFlow directly from `OPEN`, or a `DECLINED` one which moves no money), rejects (`DONE` or `DECLINED` back to `OPEN`) or cancels; `VERIFIED` and `CANCELLED` are final. Each action stores the last author or assignee action and comment.
- `GET /tasks?as=assignee|author&status=...` (paged; visible only to the task's author and assignee) and `GET /history` (verified entries, any member, paged).

**The stored balance** moves in the verify transaction by one atomic `UPDATE group_funds SET balance = balance + :delta` (never read-modify-write); a verified decline moves 0. Every transition is one compare-and-set update (`status = :expected` and the actor's own `author_id` / `assignee_id` and the fund enabled), the loser gets a coded 409. A `ResourceGate<Task>` (available: group active and fund enabled; visible: author or assignee). The caller's current role is checked on every action. New coded `GROUP_FUND_*` errors in `ERROR_CODES.md`.

**Account lifecycle:** a deactivated caller is refused; a deactivated person's tasks stay visible with the real name (`getUserSummariesByIds`, no active filter), they are left out of a new InFlow's assignees.

**Out of scope:** notifications (B31), the client, session-linked tasks, receipts, recurring fees, split options, an event log.

**Tests:** Spock for the rules; ITs through the real pipeline for every role gate and the visibility rule (another owner or admin sees nothing), the disabled fund refusing every action, and `balance == opening_balance + Σ counted verified` after a mixed sequence; a **real two-thread race on PostgreSQL** (two verifies of one task count once; a Treasurer change racing a verify); name as not run: two real server instances, and the small race of a task created for a member being removed at that moment (benign, the Treasurer can cancel it). Release notes: `SERVER.md`.

**Delta from B29 (2026-12-10, owner):** the assignee of an OutFlow request is always the Treasurer, and **author equal to assignee is a valid case**, including after a Treasurer change (B29 moves the old Treasurer's `OPEN` and `DONE` tasks and does not special-case a task the new Treasurer already authored or was assigned). Every transition rule here must work when the author and the assignee are the same person (for example a member who becomes Treasurer holding their own request). What B29 left for this ticket: the `GroupFundTask` entity and `GroupFundTaskRepository` exist (B29 only uses `existsTaskOfUser`, `moveAuthored` and `moveAssigned`); `author_action` and `assignee_action` are plain `String` columns because their values are this ticket's to define (add an enum when you do); `group_funds.balance` is written by B29 only at creation, so it is `updatable = false` on the entity and **must be moved only by the atomic SQL update**, never saved back from an entity.

**Delta from B29 (2026-12-10, owner): `deadline` is an instant, not a date.** The column is `TIMESTAMPTZ` and the entity field an `Instant` (V128 was changed before it merged). The request and response carry an ISO-8601 instant; the default when none is sent is the **last instant of the current month in `Asia/Ho_Chi_Minh`** (23:59:59.999 local on the last day), computed by the server. Anything that compares a deadline with now (an overdue flag, a sort) compares instants.

**Delta (2026-12-10, owner): editing is allowed in any non-final status.** The author edits a task while it is `OPEN`, `DONE` or `DECLINED` (never `VERIFIED` or `CANCELLED`, which stay immutable). A change of the **amount or the deadline** on a `DONE` or `DECLINED` task sends it back to `OPEN` and clears the assignee's last action and comment (the assignee confirms again), as one compare-and-set update (`WHERE status = :expected` and the author's own id); a **message-only** edit keeps the status. This replaces the design's "edits only while `OPEN`": the cheat check it served (the amount cannot change between "done" and "verify" without the assignee agreeing) is kept by the reset. Applies to a member's own OutFlow request the same way. Tests: an edit of each status, the reset, the message-only case, the final statuses refused, and a race between an edit and the assignee's `done` (two threads, one wins, the loser gets the coded 409). Whether the assignee is notified of an edit is a B31 question: log it in `NOTIFICATION_USE_CASES.md` when B31 is picked up.
