# SESSION-99 · Group session: the owner or an admin marks it Done (statistics run now) and can Re-open it (statistics are subtracted)

**Status:** `TODO`
**Type:** New feature (extends SESSION-53, SESSION-50)
**Depends on:** SESSION-53 (done); decide with SESSION-79 and SESSION-75 at pickup (same job rows, see below). Client pair: CLIENT-SESSION-76.
**Filed:** 2026-12-09, `/ticket` from an owner request: a group wants to close a session by hand, so its statistics count at once and members can no longer change its records, and wants a way to change a record after the 24-hour guard has passed.

**Today.** A group session's records can be added, updated and deleted by its players until `scheduledEndAt + 24h` (SESSION-50, no override). Once that guard has passed the statistics runner counts the `COMPLETED` session (SESSION-53) and writes a row in `session_stats_jobs`; a counted record can never be changed again, and nothing subtracts a counted session (only a season has a ledger and an exact subtract, SESSION-55).

**What it does.** For a `COMPLETED` **group** session of a sport with statistics **on**, a group owner or admin has two actions. The state is the job row (owner, 2026-12-09): no row means not counted yet and the session is open; a counted row means it is Done.

1. **Done** (no job row yet): claims the job row and counts the session now, without waiting for the 24-hour guard. From the claim on, nobody (members, owner, admin) can add, update or delete a record of it. A row in any status other than `REOPENED` locks the records.
2. **Re-open** (a counted row, `DONE` or `SKIPPED`): subtracts exactly what the session added, read from the job's `result.counted` (the games counted, `"<ranking>-<recordId>"`; the records are frozen once counted, so they still say what was added): the personal rows, partner and pair groupings, the group member rows, the group head-to-head, the region and country counters of the ranking games, and the seasons that counted it (reusing the season ledger's subtract). The row becomes the new status **`REOPENED`**, not deleted: a deleted row on a session past its guard would be counted again by the next runner tick, so the runner ignores `REOPENED`. While `REOPENED`, records are writable again with **no 24-hour limit** (members and owner/admin, as before), until Done is pressed again, which counts the session as in 1. This is also how a group changes a record after the 24-hour gate.

Both are `POST` calls on the session (paths and error codes at pickup), caller an **active** owner or admin of the session's group; a system comment in the session thread says who marked it Done or re-opened it (the SESSION-GL-63 precedent for record changes). A sport with statistics off has no Done and no Re-open: the call is refused with a coded error, and **the client does not show the buttons** (CLIENT-SESSION-76). The session response tells the client the state (open, Done, re-opened) and whether the sport has statistics on.

**Edge cases.** Not `COMPLETED`, not a group session, sport statistics off, group not active, caller not owner or admin, a deactivated caller (explicit `isActive` check through `UserService`; the filter is not relied on), job `RUNNING` (wait: 409), already Done, nothing to re-open: each a coded 4xx with its en/vi copy (`ERROR_CODES.md`, client `errors:codes`). A group whose own statistics switch is off (SESSION-78) still has personal rows counted, so Done and Re-open apply. A job in `RETRY` or `FAILED` counted nothing (the count is one transaction): Re-open only flips it to `REOPENED`, no subtract. **MAX and MIN stats:** none exists today (every catalog stat is a sum), so the subtract is exact; a best-time stat cannot be subtracted (`STATISTIC_RANKING_DESIGN.md`), which SESSION-58 must settle before it ships.

**Design review (answer at pickup, do not skip).**
- *Table or column:* no new table; one new job status `REOPENED` and a session response field. Say whether the response reads the job rows in one batch per page (no N+1).
- *Status meaning:* `REOPENED` = nothing counted, the runner skips it, records writable, only Done moves it on. Not revivable by the runner.
- *Two at once:* two Done presses, or Done against the runner's own claim: the job row's primary key (the insert claim) decides, the loser answers "already Done". Re-open against the runner (`RUNNING`) or against a Done: compare-and-set on the row status, the loser refuses. A record write racing a Done: the write path checks the row inside its transaction.
- *Identity and time:* the key is the session id (the job's primary key); no time zone rule.
- *Failure and visibility:* a failed count on Done leaves the row `RETRY` (locked, retried by the tick) and says so; a failed subtract on Re-open is all or nothing in one transaction and leaves the row as it was; an operator reads `session_stats_jobs.last_error` and the log.
- *What the tests can prove:* the status flow, the lock, the subtract against the add (a counted session, Re-open, the counters equal the state before) on H2 with the real pipeline; PostgreSQL lock order and two real instances are not run.

**Interactions to settle at pickup.** SESSION-79 (queue at completion): its `PENDING` row (waiting for the guard, writes still open) must not lock the records; Done turns it into a count now. SESSION-75 (pruning `DONE` rows after about 30 days): a pruned row leaves no ledger, so a Re-open after that cannot subtract and the session would look uncounted; decide the retention (keep `result` longer, refuse Re-open past the horizon, or the SESSION-77 rebuild). SESSION-44 (join on a `COMPLETED` session) is unrelated.

**Notifications.** Whether members are told on Done and Re-open is not decided: no notification feature exists yet; logged in `documentation/md/NOTIFICATION_USE_CASES.md`.

**Client contract change.** A new field on the session response, the new system comments (new `SystemCode` values, client-mirrored) and the new error codes: all handled by CLIENT-SESSION-76, which must ship with this ticket.

**Out of scope:** standalone sessions; a session of a sport with statistics off; notifications; the SESSION-75 retention and the SESSION-79 queue (settled with them); best-time (MAX/MIN) stats (SESSION-58); editing a record in place while Done (Re-open first, owner decision 2026-12-09); the client (CLIENT-SESSION-76).

**Tests:** Spock for the gate (each refusal), the lock on the record write path and the subtract (every stat family); an integration test through the real pipeline in `server/src/test/java/com/sportconnect/integration/` (Done counts at once and locks, Re-open restores the counters to the state before, a re-opened session is not counted by the runner, writes reopen with no 24-hour limit, a member and a deactivated caller are refused, a season that counted the session is subtracted); mutation check per rule; update `BACKGROUND_JOBS.md`, `STATISTICS_JSONB_REFERENCE.md` § 6 and the session-impl `CLAUDE.md`.

## Note from SESSION-105 (2026-12-18)

A group with a leaderboard reset set keeps a second node, `group_member_stats.current_stats` (the games of sessions that ended on or after the reset date, the session's `COALESCE(scheduledEndAt, scheduledStart)` against `group_stats_reset.applied_at`). A Re-open that subtracts a session from the group member rows must also subtract it from `current_stats` when the session's end is on or after `applied_at`, and must refuse (or wait) while the group's `group_stats_reset.state` is not `READY` (the recount is rewriting those rows). The job result of a session counted from SESSION-105 on carries `g` (the group counted into, `0` when the switch was off) and `p` (the players given the `sessions` count) to subtract exactly.
