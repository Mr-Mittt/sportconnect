# Group leaderboard reset: requirement, decisions and the flow of every case (SESSION-105)

Ticket: `MVP/SESSION-105_GROUP_LEADERBOARD_RESET_FROM_A_PAST_DATE.md` (client pair CLIENT-SESSION-82, follow-up SESSION-106).
Server rules in short: `modules/session/session-impl/CLAUDE.md` rule 33. Data shapes: `documentation/md/STATISTICS_JSONB_REFERENCE.md` §4.1.1.
Job, failure and retry: `documentation/md/BACKGROUND_JOBS.md`. Error codes: `documentation/md/ERROR_CODES.md`.
Code: package `com.sportconnect.session.stats` (`GroupStatsReset*`), reads in `SessionStatisticsServiceImpl`, `LeaderboardServiceImpl`, `LeaderboardBoardBuilder`, `LeaderboardRanker`.

## 1. Requirement

The owner or an admin of a group picks a **reset date**. From then on the group's member statistics and its leaderboard count only the games of sessions that **ended on or after that date**. Everything else is untouched: the all-time statistics, the head-to-head (stays all-time), the players' own statistics, seasons, the region and country boards, and the games themselves. The date can be re-picked (earlier or later) or cleared. Setting, changing or clearing writes a group system post (`GROUP_STATS_RESET`).

Date rules: today at the latest, not before the day the group was created, both read in the group's timezone. The recount is a background job; while it runs the group's reads return no data and say why (`resetState`).

## 2. Decisions (owner, 2026-12-18, `/workon`)

| # | Decision | Why |
|---|---|---|
| 1 | Entry point is a sibling call `PUT /api/sessions/group/{groupId}/stats-reset` with `{resetDate \| null}`, not a field of the settings call | A reset is a heavy, queued operation with its own states and errors; settings stay a cheap save |
| 2 | `group_member_stats.stats` stays all-time; a new `current_stats` column holds the games from the reset date; `previous` is derived (all-time minus current), never stored | The all-time numbers and head-to-head stay intact and a clear needs no rebuild of them |
| 3 | The statistics screens and the board read `current_stats` when a reset is applied; head-to-head stays all-time | One reset date for what the group shows, all-time kept for history |
| 4 | While `PENDING` or `FAILED` the reads return **no data** plus `resetState`; the UI shows "rebuilding, try again later" | Never show numbers that are half moved |
| 5 | A date change recounts only the sessions **between the old and the new date**, on the cheaper side (see §5) | A re-pick of a nearby date should not rescan the group's whole history |
| 6 | One row per group in `group_stats_reset` is both the state (`READY`/`PENDING`/`FAILED`, token, attempts, cursor, error) and the lock | One place decides who may count; also the auto-retry record the owner asked for |
| 7 | The request takes the row `FOR UPDATE`; the statistics engine takes it `FOR SHARE` for the whole counting transaction | The flip waits for counts in flight, and no count runs during a recount; `FOR SHARE` lets counts run in parallel |
| 8 | Per member row a `reset_token` stamp makes a retry idempotent | A retry skips rows already moved, so a member is never counted twice |
| 9 | A session counted **before** SESSION-105 is assumed to have been counted into the group rows; new job results carry `g` (group, `0` = switch was off) and `p` (players given the `sessions` stat) | Old results have no marker; the clean-up of the wrong cases is SESSION-106 |
| 10 | Season `initRank` is unchanged | It is read once when a season starts and is not synced again |
| 11 | No board rebuild in the request; the recount's last step rebuilds it (owner, 2026-12-18) | The request stays cheap; the board is current as soon as the recount ends, with no wait for a refresh or the nightly job; same builder and claim as the nightly pass |

## 3. Request flow (`GroupStatsResetServiceImpl.requestReset`)

Order of checks, every refusal before any write:

1. Group missing or inactive: 404 `GROUP_NOT_FOUND`.
2. Caller not `canManageMembers`: 403 `SESSION_GROUP_ADMIN_REQUIRED` (a member) or `SESSION_GROUP_MEMBER_REQUIRED` (not a member). A deactivated caller is refused by the request gate (401) and again by an explicit `getActiveUserIds` check.
3. The group's sport has statistics off: 409 `SESSION_GROUP_STATISTICS_NOT_AVAILABLE`. The group's own switch off: 409 `SESSION_GROUP_STATISTICS_OFF`. No timezone for the group's region: 409 `SESSION_SEASON_TIMEZONE_MISSING`.
4. Date after today (group zone) or before the creation day: 400 `SESSION_GROUP_RESET_DATE_INVALID`, `errorParams.reason` `FUTURE` or `BEFORE_GROUP_CREATED`. Today and the creation day are allowed. A `null` date skips this step.
5. Lock the reset row `FOR UPDATE` (made first by `GroupStatsResetRows`, its own transaction). Then by the row state and date, see the cases below.

## 4. The cases

`applied` = the date `current_stats` reflects now (null = no reset). `target` = the date asked for.

| Case | Request answer | Row written | Recount | Reads while it runs | Post |
|---|---|---|---|---|---|
| **First reset** (`applied` null, date D) | 200, `resetState: PENDING`, `targetDate: D` | `PENDING`, target D, token +1, attempts 0, due now | `SUBTRACT_FROM_ALL_TIME` over [floor, D) or `REBUILD` over [D, ceiling), whichever lists fewer sessions | no data, `resetState: PENDING` | "restarted from D" |
| **Re-pick later** (D2 after D1) | same | target D2 | `SUBTRACT` over [D1, D2) or `REBUILD` | same | yes |
| **Re-pick earlier** (D2 before D1) | same | target D2 | `ADD` over [D2, D1) or `REBUILD` | same | yes |
| **Clear** (`null`, a reset applied) | 200, `PENDING`, no `targetDate` | `PENDING`, `clearing = true` | clear every member's `current_stats` (one statement per group and sport) | same | "cleared" (`date` is empty) |
| **Clear with nothing applied** | 200, `READY` | nothing | none | n/a | none |
| **Same date as applied** | 200, `READY` | nothing | none | normal | none |
| **A reset is `PENDING`** (any new request) | 409 `SESSION_GROUP_RESET_IN_PROGRESS` | nothing | none | unchanged | none |
| **After `FAILED`** (any date, even the old one) | 200, `PENDING` | `PENDING`, **`rebuild = true`**, token +1 | `REBUILD` of every member's `current_stats` from the sessions | no data | yes |
| **Future date / before creation** | 400 coded | nothing | none | unchanged | none |
| **Not owner or admin, outsider, deactivated** | 403 / 401 | nothing | none | unchanged | none |
| **Statistics off (sport or group)** | 409 coded | nothing | none | unchanged | none |
| **Two requests at the same moment** | one 200, one 409 `SESSION_GROUP_RESET_IN_PROGRESS` | one run (token 1) | one | n/a | one |

Why a failed run forces a rebuild: a partly moved set of member rows has an unknown base, so a delta on it would be wrong. A rebuild recounts every member from the sessions and ignores whatever `current_stats` holds.

## 5. The recount (`GroupStatsResetRecount.run`)

1. **Claim.** The 60-second tick (`GroupStatsResetJob`) or the nudge after the request commits picks a group whose row is `PENDING`/`FAILED` and due. The lease is `next_attempt_at` (10 minutes, extended at every batch), so a crashed instance's run is taken over once it runs out.
2. **Plan.** The sessions that count are the group's sessions with a `DONE` statistics job, status `COMPLETED`, ending (`COALESCE(scheduledEndAt, scheduledStart)`) in the range. The plan counts both sides and takes the cheaper:
   - `REBUILD`: every member's `current_stats` from the sessions on or after the target.
   - `ADD` / `SUBTRACT`: the sessions between the old and new date, added to or taken out of the existing `current_stats`.
   - `SUBTRACT_FROM_ALL_TIME`: first reset only; `current_stats` starts as a copy of all-time and the sessions before the target are taken off it.
   - A request after `FAILED` is always `REBUILD`.
3. **Contributions.** The range's sessions are read again from their job results (`counted` record ids, through `SessionGames.readCounted`, which does not re-check players) and counted through the group's stat list into scratch documents per member. A result with `g = 0` (counted while the group's switch was off) is skipped; a result with no `g` (before SESSION-105) is assumed counted; `p` gives the players of the `sessions` stat when present.
4. **Batches.** Member rows in batches of 100 in user-id order, each batch in its own transaction that locks the reset row, checks the token still matches (`StaleRunException` if not) and stamps each member row with the run's token; a row already stamped is skipped. The cursor is saved after each batch.
5. **Verify.** The count of counted sessions in the range is read again; if it changed while the recount ran, the run fails with a marker that bumps the token and sets `rebuild = true` (rows stamped by the old token belong to a different set of sessions).
6. **Finish.** `state = READY`, `applied_at` = target (null for a clear), the group's board is marked dirty, and after the transaction the recount rebuilds it on its own thread (`LeaderboardRanker.buildGroupBoard`). A failure is logged and the nightly or retry pass builds it.
7. **Failure.** Attempts back off 1, 5, 15 and 60 minutes; the fifth failure leaves `FAILED`, still retried every 6 hours (the reads and the engine stay paused for the group); a new request restarts it (§4, after `FAILED`).

## 6. What the rest of the system does

| Part | While `PENDING` / `FAILED` | When `READY` with a reset applied |
|---|---|---|
| `GET .../stats`, `.../stats/members/{id}` | empty data, `resetState` | read `current_stats` |
| `GET .../leaderboard` | empty board, `resetState` | board ranked on `current_stats` (after the dirty board is rebuilt) |
| `POST .../leaderboard/refresh` | 409 `SESSION_GROUP_RESET_IN_PROGRESS` | normal |
| Nightly ranker | skips the group's board | builds it from `current_stats` |
| Statistics engine, a session of the group | job goes back to `RETRY`, due in a minute, the attempt not used | counts into `stats`, and into `current_stats` too when the session's end is on or after the reset date |
| Head-to-head, players' own stats, seasons, region and country boards | unaffected | unaffected |
| `GET .../settings` | `statsReset` shows the state | `statsReset` shows the date |

A session counted after the reset ended before the date lands in all-time only; one ending on or after the date lands in both.

## 7. Concurrency, in one picture

- Request: `FOR UPDATE` on the reset row, so it waits for every count in flight; of two requests the second reads `PENDING` and answers 409.
- Engine count: `FOR SHARE` on the same row for its whole transaction, so counts run side by side but never during the flip or a batch (a batch locks the row exclusively).
- Lock order: reset row, then user rows, then group member rows. This is the engine's existing order with the reset row in front, so no deadlock with two sessions sharing players.
- A count that starts after the flip reads `PENDING` and gives its job back; a recount batch that finds a changed token stops without writing.

## 8. What the tests prove

`GroupStatsResetIntegrationTest` (12 cases, real pipeline on H2): the authorization boundary and date limits, the switch off, the reads and board on `current` with all-time and head-to-head whole, a late count by end time, re-pick earlier and later, clear, the same date again, the engine deferring while pending, a switch-off session not subtracted, a resume that never counts a member twice, the cheaper-side delta, rebuild after a failed run, two requests at once, a request waiting for a count in flight. Spock: `GroupStatsResetDocSpec` (counter arithmetic) and `GroupStatsResetServiceImplSpec` (every request rule). 10 mutations of the rules above were each caught.

**Not proved:** PostgreSQL's own `FOR SHARE` behaviour and two real instances racing for the lease (the tests run on H2 in one JVM); a reset on a very large group (batch timing); sessions counted while the switch was off before SESSION-105 (assumed counted; SESSION-106).

## 9. Known limits and follow-ups

- SESSION-106: clean up and refill sessions counted while the switch was off before the `g` marker existed.
- SESSION-99 (re-open) and SESSION-77 (rebuild) must also move `current_stats`; notes are in those tickets.
- CLIENT-SESSION-82: picker, "Counting from {date}" label, pending notice, en/vi copy for the codes and the post.
- Notification use case (members told of a reset): `documentation/md/NOTIFICATION_USE_CASES.md`, SESSION-105 entry.
