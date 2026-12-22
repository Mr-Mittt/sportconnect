# CLAUDE.md — feedback

Owns user feedback: the `feedback` table (V135), `POST /api/feedback` and the admin list `GET /api/admin/feedback`. Depends on `common` and `user-api` only. Design: `docs/FEEDBACK_DESIGN.md`; ticket: `docs/MVP/FEEDBACK-1_*.md`.

## Rules that are easy to break

- **Rows are immutable and never deleted.** No status, no update path. The admin list reads the `FeedbackListRow` projection, not the entity.
- **The rate limit is one query** (`findCreatedAtSince`, oldest first). With 5 or more rows in the hour the wait is until the `(n - 4)`th oldest frees, not the first: a sixth row can exist through the accepted race.
- **The race is accepted:** no lock, no unique key. Do not add one without asking; the cost is one extra row.
- **Sender names use the display lookup** (`getUserSummariesByIds`, deactivated included), one call per page. Never use an active-only lookup here.
- **A deactivated caller is refused** by the filter (401), `FeedbackController.requireActiveCaller` and `submit`; the list also needs ADMIN.
- Error codes live in `FeedbackErrorCodes` and `documentation/md/ERROR_CODES.md`; the client owns the en/vi copy (CLIENT-FEEDBACK-1).

## Tests

```bash
./gradlew :modules:feedback:feedback-impl:test                        # Spock: submit rules, rate limit, list batching
./gradlew :server:test --tests "*FeedbackIntegrationTest"             # MockMvc + H2 + Redis: 401/403/200, 429, order, size cap
```

Not provable here: the two-at-once race (accepted by design).
