# FEEDBACK-1 · The feedback module: submit feedback and the admin list

**Status:** `TODO`
**Type:** New Feature
**Depends on:** none (the client tickets CLIENT-FEEDBACK-1 and CLIENT-FEEDBACK-2 wait on this one)
**Filed:** 2026-12-22, from `/feature feedback` (owner request: a table to collect user feedback, a header entry that opens a feedback dialog on the current page, an admin page to read it, paginated).

## What it does

A signed-in user sends a free-text feedback message; an admin reads all of it, newest first, one page at a time. New domain `modules/feedback` (`feedback-api`, `feedback-impl`), depending on `common` and `user-api` only; registered in `settings.gradle` and `server/build.gradle`.

**Table** (Liquibase `V135`): `feedback(id uuid pk, user_id uuid not null, message varchar(2000) not null, page_path varchar(200) not null, created_at timestamptz not null)`; no cross-domain FK; indexes `(user_id, created_at)` (the rate limit) and `(created_at desc, id)` (the list). Rows are immutable, no status. Nothing deletes from it: kept indefinitely, volume bounded by the limit below; a delete or purge is a later ticket.

**Submit:** `POST /api/feedback` `{message, pagePath}` -> `201` `{id}`. Bearer JWT required. The message is trimmed and must be 1 to 2000 characters. `pagePath` is the route the client was on, stored as text only (truncated to 200), never used as a link. Limit: 5 per user per rolling hour (count of the user's rows in the last 60 minutes, server clock).

**Admin list:** `GET /api/admin/feedback?page&size` (`@PreAuthorize("hasRole('ADMIN')")`; size 20 by default, at most 50; newest first) -> `ApiResponse<Page<FeedbackAdminResponse>>` with `id, userId, senderName, avatarUrl, message, pagePath, createdAt`. Names come from one `UserService.getUserSummariesByIds` call per page (no N+1; includes deactivated senders, so the real name shows: SESSION-66 display rule). The query selects only the columns the list uses (projection, SESSION-87 rule). The admin path is checked against the existing admin controllers at pickup.

**Error codes** (registered in `documentation/md/ERROR_CODES.md`): `FEEDBACK_MESSAGE_REQUIRED` (400), `FEEDBACK_MESSAGE_TOO_LONG` (400), `FEEDBACK_RATE_LIMITED` (429, `TooManyRequestsException`, carries the seconds until the oldest of the five frees). The client owns the en/vi copy: CLIENT-FEEDBACK-1 adds it (filed alongside this ticket).

**Account lifecycle:** a deactivated caller is refused: the request filter (401), the controller's active-caller check (`UserService.getAccessState`, as `MediaController.requireActiveCaller`) and again in the service. A non-admin on the admin list gets 403, anonymous 401.

**Two at once (accepted, on purpose):** two simultaneous submits by one user can both pass the count and let a 6th row in. No lock or unique key: the cost is one extra feedback row. Operator view: an `INFO` log per submit (id, user id) and a `WARN` when the limit is hit.

**Out of scope:** categories, rating, attachments, status or reply, delete, export, filters or search in the admin list, anonymous feedback, any notification to admins (owner, 2026-12-22: not needed, so nothing is logged in `NOTIFICATION_USE_CASES.md`), any client work (CLIENT-FEEDBACK-1 and -2).

**Tests:** Spock for the validation, trim, truncation and rate-limit rules, each mutation-checked. An integration test in `server/src/test/java/com/sportconnect/integration/` for the boundaries (non-admin 403, admin 200, deactivated caller 401, anonymous 401), a real write (the `NOT NULL` columns), the paging order and size cap; the `feedback` table is added to the H2 `schema.sql`. Not provable here: the two-at-once race (accepted, see above). **Review gate** after this ticket: the data model and the response shapes are fixed here, before the client builds on them. Release note under `## Unreleased` in `documentation/release-notes/SERVER.md` (the migration is applied automatically, nothing to run on the box). Design write-up: `modules/feedback/docs/FEEDBACK_DESIGN.md`.
