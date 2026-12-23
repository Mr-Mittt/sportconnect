# Group fund — design (v1)

**Status:** planned, approved by the owner 2026-12-09 (`/feature` session). Tickets filed 2026-12-09: B29, B30, B31, CLIENT-GROUP-FUND-1 to 3 and B32 (V1);
the chain and its review gates are in `documentation/md/NEXT_TOPICS.md` § Group fund. Module: `modules/social/group-impl`, client `client/src/features/groups`.

## What it is

A group can switch on a **group fund**. A **Treasurer** (any member, chosen by the owner or an admin) collects money from members
(**InFlow** tasks) and pays it out; any member can ask the fund for money (**OutFlow** request, always assigned to the
Treasurer). The fund balance moves only when a task is **verified**. VND only for now (a constant, no per-country currency).

## Rules (owner decisions)

**Settings.** `Group fund` on/off (owner or admin; owner decision 2026-12-10: an admin has every fund setting the owner has, the first
enable and the Treasurer change included). The **first** enable picks the Treasurer and may set an opening balance (default 0). Turning it off asks for a confirmation; everything stays stored, no task can be advanced and the fund
tasks disappear; the Fund tab then shows owners and admins a "currently disabled" note with a link to the setting. Turning it
on again keeps the Treasurer and the balance. The old `Show transactions` setting is dropped: the history is always visible to
every member while the fund is enabled.

**Treasurer.**
- Is the only one who creates **InFlow** tasks: for one or several members (the server splits it into one task per assignee, same
  amount each), with an optional message and a deadline (default: end of the current month). The Treasurer may include themself;
  that row is a normal task with author and assignee the same person: created `OPEN`, then verified by hand straight from `OPEN`
  (owner, 2026-12-10: no auto-verify, no `DONE` step, the verify comment is optional).
- Records a **direct expense** (an OutFlow with no assignee, **verified on creation**); it needs a message.
- Edits (the amount and the message only while `OPEN`, the deadline in any non-final status and with no reset, owner 2026-12-11), cancels, reminds and verifies InFlows; marks members' requests `DONE` or `DECLINED`.
- Cannot leave or be removed. Only the **owner or an admin** change the Treasurer, at any time; every `OPEN`, `DONE` and `DECLINED` task the old Treasurer
  holds (InFlow author, OutFlow assignee) moves to the new one in the same transaction. A deactivated Treasurer is replaced the same way.

**Members.** Create an OutFlow request (fixed assignee: the Treasurer; amount, optional message, deadline default end of month);
mark their InFlows `DONE` or `DECLINED` (optional message); verify their own request after the Treasurer marked it; cancel and remind
their own requests; see "Your tasks" and "Your requests" (collapsible, each with a status filter, open and done by default), the balance
and the history.

**Statuses** (`CLOSED` was considered and **rejected by the owner**):

| Status | Meaning | Next |
|---|---|---|
| `OPEN` | waiting for the assignee | `DONE`, `DECLINED`, `CANCELLED`, (InFlow, Treasurer) `VERIFIED` directly |
| `DONE` | the assignee says it is done | `VERIFIED`, back to `OPEN` (author rejects), `CANCELLED` |
| `DECLINED` | the assignee declined | `VERIFIED` (acknowledged, **no money**), back to `OPEN` (author rejects), `CANCELLED` |
| `VERIFIED` | final | none |
| `CANCELLED` | final | none |

A `VERIFIED` task **counts** toward the balance unless its last assignee action is `DECLINED` (a declined task that the author
verified moved no money). The history shows both; the assignee's last action tells them apart.

**Money.** Integer VND (`BIGINT`, 1 to 10^12 per task), the balance may go below zero, nothing is refused for lack of funds. A
verified or cancelled task is immutable; a correction is a new entry. Each task keeps the **last** author action with its comment and the
**last** assignee action with its comment (`author_action/author_comment`, `assignee_action/assignee_comment`); there is no event log.

**Leaving and removal.** Refused while the member has an `OPEN` or `DONE` task as author or assignee (and always for the Treasurer).
`VERIFIED` and `CANCELLED` tasks do not block.

**Visibility.** A task is visible only to its author and its assignee (another owner or admin does not see it). History and balance:
every member of the group.

**Notifications.** Assign, done, declined, verified, rejected, cancelled and remind each notify the other person, no limit for now.

**Deactivated users.** They cannot act; their tasks stay visible with the real name (display lookup); they are left out of the
InFlow assignee list (`getActiveUserIds`).

## Data model (migration, additive)

- `group_funds`: `group_id` (unique), `enabled`, `treasurer_id`, `currency` (`'VND'`, frozen at the first enable), `opening_balance`,
  **`balance`** (stored, starts at the opening balance), timestamps. One row per group, created on the first enable.
- `group_fund_tasks`: `id`, `group_id`, `kind` (`IN`/`OUT`), `author_id`, `assignee_id` (null for a direct expense), `amount`, `message`,
  `deadline` (`TIMESTAMPTZ`, an instant; owner 2026-12-10, was a `DATE`), `status`, the two action/comment pairs, `is_direct`, `verified_at`, timestamps. Check: `is_direct` implies
  `status = 'VERIFIED'` and a message. Indexes: `(assignee_id, status)`, `(author_id, status)`, partial `(group_id, verified_at DESC) WHERE status = 'VERIFIED'`.
  Rows are never deleted (money records): no retention rule.

**Stored balance.** The balance is a column, updated **in the same transaction** as the status change by an atomic SQL
`UPDATE group_funds SET balance = balance + :delta WHERE group_id = :id` (delta = +amount for an InFlow, -amount for an OutFlow, 0 for
a verified decline); never read-modify-write in Java, so two concurrent verifications cannot lose an update. A stored number can drift,
so an IT asserts `balance == opening_balance + Σ counted verified` after a mixed sequence, and a mismatch is a bug to fix, not tolerate.

## Concurrency and access

- Every transition is one **compare-and-set** update: `WHERE id = :id AND status = :expected AND <the actor's own authority>
  (assignee_id / author_id = :caller)` and the fund is enabled; the loser gets a coded 409. So two verifies cannot both count, a
  Treasurer change racing a verify makes the old Treasurer's update match nothing, and a disable racing an action stops the action.
- `ResourceGate<Task>`: available = group active and fund enabled; visible = author or assignee. The caller's current role is checked on
  each action, never "who created it".
- Known small race, not closable without a lock: a task created for a member who is being removed at the same moment. Benign (the
  Treasurer can cancel it); named, not proven by a test.
- Cheat checks: only the Treasurer creates money in; a member's request needs the Treasurer to mark it done and the member to verify it;
  the amount and the message can be edited only while `OPEN` (so the amount cannot change between "done" and "verify" without the assignee agreeing; owner 2026-12-11, replacing the reset rule), the deadline in any non-final status; the Treasurer's own power is deliberate and leaves a trail
  (the always-visible history). Collusion of the Treasurer with others cannot be prevented by the app.

## Endpoints (all authenticated, deactivated callers refused, group must be active)

`/api/groups/{groupId}/fund`: `GET` state and balance; `PUT` enable/disable; `PUT /treasurer` (owner or admin); `POST /inflows`, `POST /outflows`,
`POST /expenses`; `POST /tasks/{id}/{done|decline|verify|reject|cancel|remind}`; `PUT /tasks/{id}` (edit while `OPEN`);
`GET /tasks?as=assignee|author&status=…`; `GET /history`. New `GROUP_FUND_*` error codes (en/vi on the client), including
`GROUP_FUND_TREASURER_CANNOT_LEAVE` and `GROUP_FUND_MEMBER_HAS_OPEN_TASKS` from `leaveMember` and `removeMember`.

## Notifications

Group has **no outbox yet** (B21 is `TODO`, join requests and invitations). The fund adds `group_outbox_events` and a relay job (the
Post outbox pattern) with `group.fund.task.{assigned,done,declined,verified,rejected,cancelled,reminded}`, and a consumer in
`notification-impl`. The use cases are logged in `documentation/md/NOTIFICATION_USE_CASES.md` when the ticket is filed.

## Client

A `fund` tab in `GroupTabs` (all members when enabled; owner and admin only when disabled, with the note and a link to the setting); a
Settings section "Group fund" (switch with a confirmation on turning off, Treasurer picker for the owner or an admin, opening balance on the first
enable); the Fund tab (balance, history, Treasurer actions, the request dialog, "Your tasks" and "Your requests"); mirrored enums and en/vi copy.

## Out of scope (the "next consider" ticket)

Session-linked tasks; recurring fees; receipts and attachments; export; payment or bank links; split options (all members, split amounts);
an event log; per-country currency; deleting a group with a non-zero fund.

## Not changing

Group settings and their endpoints, `transferOwnership`, chat sync, posts, sessions, the reference module, `JwtAuthenticationFilter`.

## Delta from B31 (2026-12-11)
- A Treasurer change moves `DECLINED` tasks too (B29 moved only `OPEN` and `DONE`): a declined InFlow is still open to its author (verify with no money, or cancel), so it must not stay with the old Treasurer. The leave and remove guard still looks only at `OPEN` and `DONE` (`BLOCKING_STATUSES`); the move set is its own constant, `MOVABLE_STATUSES`. The new Treasurer is told with one `group.fund.task.transferred` event when at least one task moved.

## Delta 2026-12-11 (B31, owner)
- **Edit rule:** the amount and the message change only while the task is `OPEN` (`409 GROUP_FUND_TASK_EDIT_NOT_ALLOWED` otherwise); the deadline changes in any non-final status and never sends the task back to `OPEN`. The reset-to-`OPEN` rule of B30 is gone (a reject is the only way back). An edit sends **no notification**.

## Delta 2026-12-23 (B37, owner): the Treasurer's payment details
- The fund carries payment details the Treasurer writes: a QR picture (`payment_qr_media_id`, a `GROUP_FUND_QR` media id, private bucket) and four text fields (bank name 100, account number 50, holder 100, note 500), plus who set them last and when. Seven nullable columns on `group_funds` (V137), not a table. Design and review answers: `GROUP_FUND_PAYMENT_INFO_DESIGN.md`; ticket `MVP/B37_*`.
- Only the **Treasurer** writes (not the owner or an admin; a deactivated Treasurer is refused). Every member reads them while the fund is enabled; while it is disabled a plain member gets nothing and the Treasurer gets only `paymentInfo`.
- The details **stay** when the Treasurer changes; `updatedById` lets the client warn that the person who set them is no longer the Treasurer.
