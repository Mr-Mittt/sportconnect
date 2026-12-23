# Feedback Module — Feature Backlog

**Version:** MVP
**Module:** `modules/feedback` (`feedback-api`, `feedback-impl`)
**Last updated:** 2026-12-22 (FEEDBACK-1 done)

---

## How to use this file

- Pick the first `TODO` ticket in the open table
- Mark it `IN PROGRESS` at the start of the session; move it to Done when implementation + tests are complete
- Use `/workon feedback MVP` to resume

The module owns user feedback: the `feedback` table, the submit endpoint and the admin list. Created by the `/feature feedback` session of 2026-12-22.

**Related tickets in other backlogs:** client CLIENT-FEEDBACK-1 (header entry and dialog), CLIENT-FEEDBACK-2 (admin page); both wait on FEEDBACK-1.

---

## Open (TODO / IN PROGRESS)

| # | Ticket | Title | Status |
|---|---|---|---|

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [FEEDBACK-1](MVP/FEEDBACK-1_FEEDBACK_MODULE_SUBMIT_AND_ADMIN_LIST.md) | The feedback module: `feedback` table (V135), `POST /api/feedback` (5 per user per hour), admin `GET /api/admin/feedback` paged; **review gate** after it | `DONE` (2026-12-22) |
