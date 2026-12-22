# Feedback module — design (FEEDBACK-1)

A signed-in user sends a free-text message; an admin reads all of it, newest first, one page at a time. New domain `modules/feedback` (`feedback-api`, `feedback-impl`), depending on `common` and `user-api` only.

## Data

Table `feedback` (`V135`): `id uuid pk, user_id uuid not null, message varchar(2000) not null, page_path varchar(200) not null, created_at timestamptz not null`. No cross-domain foreign key. Indexes: `(user_id, created_at)` for the rate limit, `(created_at desc, id)` for the list.

- **Table, not a column:** the list queries it by time and the limit by user.
- **No status:** a row is written once and never changes. Nothing deletes from it; volume is bounded by the limit (5 per user per hour). A purge or delete is a later ticket.
- **Reader selects only what it shows:** the admin list uses the projection `FeedbackListRow`, not the entity.

## Endpoints

- `POST /api/feedback` `{message, pagePath}` -> `201 {id}`. Message trimmed, 1 to 2000 characters (`FEEDBACK_MESSAGE_REQUIRED`, `FEEDBACK_MESSAGE_TOO_LONG`); `pagePath` stored as text only, truncated to 200, never used as a link; a missing one is stored empty.
- `GET /api/admin/feedback?page&size` (`hasRole('ADMIN')`; size 20 by default, 50 at most) -> `ApiResponse<Page<FeedbackAdminResponse>>` with `id, userId, senderName, avatarUrl, message, pagePath, createdAt`. Sender names come from one `UserService.getUserSummariesByIds` call per page, deactivated senders included (SESSION-66 display rule), so there is no N+1.

## Rate limit

5 per user per rolling hour, server clock. One query returns the user's send times of the last hour, oldest first; with `n >= 5` the wait is until the `(n - 4)`th oldest plus one hour (`FEEDBACK_RATE_LIMITED`, 429, `errorParams.seconds`, rounded up, at least 1). `n` can exceed 5 only through the race below.

**Two at once (accepted, on purpose):** two simultaneous submits by one user can both pass the count and let a 6th row in. No lock or unique key: the cost is one extra feedback row. Not provable here (one JVM, H2); the six-row wait is covered by a Spock case.

## Account lifecycle

A deactivated or unprovisioned caller is refused three times: the request filter (401), the controller's `requireActiveCaller` and `FeedbackServiceImpl.submit`. A non-admin on the list gets 403, anonymous 401.

## Operator view

`INFO` per submit (feedback id, user id); `WARN` when the limit is hit (user id, count).

## Out of scope

Categories, rating, attachments, status or reply, delete, export, filters or search, anonymous feedback, admin notifications (owner, 2026-12-22: not needed, so nothing in `NOTIFICATION_USE_CASES.md`), all client work (CLIENT-FEEDBACK-1 header entry and dialog, CLIENT-FEEDBACK-2 admin page).
