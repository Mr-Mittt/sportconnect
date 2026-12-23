# FEEDBACK-1 · The feedback module: submit feedback and the admin list

**Status:** `DONE` (2026-12-22)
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


## Implementation summary (2026-12-22)

Built as approved; no divergence from the design above except the points under "Decisions".

**Built:** modules `feedback-api` and `feedback-impl` (registered in `settings.gradle` and `server/build.gradle`); `V135__create_feedback.sql` and its H2 mirror; entity `Feedback`, projection `FeedbackListRow`, `FeedbackRepository` (`findCreatedAtSince`, `findAdminRows`); `FeedbackServiceImpl` and `FeedbackController`; `FeedbackErrorCodes`; three rows in `ERROR_CODES.md`; `FEEDBACK_DESIGN.md`; `modules/feedback/CLAUDE.md`; release note under `## Unreleased` in `SERVER.md`.

**Decisions**
- A missing `message` is the same coded 400 (`FEEDBACK_MESSAGE_REQUIRED`) as an empty one, so the request record has no `@NotNull` (which would give an uncoded validation error). A missing `pagePath` is stored as an empty string (the column is `NOT NULL`).
- `FEEDBACK_MESSAGE_TOO_LONG` carries `{max: 2000}`, a small addition to the spec that lets the client show the limit.
- The rate limit reads the send times of the last hour in one query and waits for the `(n - 4)`th oldest, so a 6th row from the accepted race still gives a correct wait (a Spock case proves it; a first draft of the test missed it and a mutation survived until the case was added).
- The controller refuses a null user id as well as a deactivated one.

**Tests:** Spock `FeedbackServiceImplSpec` 20 (trim, empty, null, 2000 vs 2001, trimmed length, path truncation, 4 vs 5 vs 6 rows, wait seconds, deactivated and unprovisioned caller, list batching and order, size default and cap, missing sender). `FeedbackIntegrationTest` 9 (anonymous 401 on both, deactivated caller 401 with an ADMIN token, non-admin 403, admin 200, a real insert into the `NOT NULL` columns, coded 400s, the sixth message 429 with `seconds` and another user not limited, rows older than an hour not counted, order newest first with a deactivated sender's real name, size 20 default and 50 cap with paging). 8 mutations killed (limit boundary, length boundary, trim, path truncation, which row the wait uses, size cap, active check, empty-page guard). Not provable here: the two-at-once race (accepted by design).

**Census:** new endpoints, table and module only; every existing consumer is compatible as-is. Client: no existing contract changed. CLIENT-FEEDBACK-1 and CLIENT-FEEDBACK-2 were named in this ticket as filed but were missing from `client/docs/BACKLOG_MVP.md`; filed at pickup as rows 42 and 43. No client-mirrored enum was added; the en/vi copy of the three codes is CLIENT-FEEDBACK-1.

**Review gate:** the data model and the response shapes are fixed here, before the client builds on them.
