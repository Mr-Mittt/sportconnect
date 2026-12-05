# SESSION-95 · Session status jobs run more often

**Status:** `DONE` (2026-12-05)
**Type:** Enhancement
**Depends on:** none
**Filed:** 2026-12-05, owner (statuses lagged by up to 15 minutes).

## What it does

`startOngoingSessions` runs every minute; `closePastSessions` and `cancelUnpreparedSessions` every 5 minutes (all were every 15). The three stay separate methods and transactions.

## Implementation summary

- Each cron is a property with the new schedule as its default: `app.session.lifecycle.start-cron`, `close-cron`, `cancel-cron`.
- The test profile sets all three to `-` (off): with a 1-minute tick the job could change a test's sessions mid-run.
- **Test:** `SessionGenerationJobSpec` (defaults and property names). Full `:modules:session:session-impl:test` and `:server:test` pass.
- **Cost:** judged from the queries and indexes (`idx_sessions_status_scheduled_start`); not measured on PostgreSQL.
- **No** API, database or client change.
