# SESSION-114 · A standalone session can be cancelled by its host while nobody else has joined

**Status:** `DONE` (2026-12-29)
**Type:** Enhancement · **Depends on:** none (the client side is CLIENT-SESSION-87, which shows the button; deploy this first)
**Filed:** 2026-12-29, owner: as the host of a standalone session there is no "Cancel session" button. That is deliberate in the client (CLIENT-SESSION-12 removed it for every session, CLIENT-GROUP-SESSION-1 brought it back for group sessions only), but the server has no rule of its own: `cancelSession` lets the host cancel any standalone session that is not `COMPLETED` or `CANCELLED`, whoever has joined. The owner wants the button back for the case that costs nobody anything.

## What it does

The host (the creator) of a **standalone** session (`groupId == null`) can cancel it while its status is `PREPARING` or `SCHEDULED` and **no user other than the host has a `JOINED` row** on it. Any other standalone cancel is refused with a new coded 409, `SESSION_CANCEL_HAS_PARTICIPANTS` (the `status` stays in the error params where the existing `SESSION_NOT_CANCELLABLE` has it). Rows in `INVITED` or `REQUESTED` do **not** block the cancel: nobody has committed. A group session is unchanged (the host, or the group's owner or admin, cancels it in `PREPARING`, `SCHEDULED` or `ONGOING` as today).

Entry point: `POST /api/sessions/{sessionId}/cancel` (existing; body `{reason?}`). Inputs and outputs are unchanged on success (the cancelled `SessionResponse`); the new case is the refusal. `ONGOING` is not cancellable for a standalone session (a new refusal: `SESSION_NOT_CANCELLABLE`, the existing code, or the new one, decided at pickup against the client's error copy).

## The rule, precisely

- **Who:** only the host. `requireCanModify` today lets the creator (and a group owner or admin for a group session) through; for a standalone session that is the creator alone, so nothing new is needed for "who".
- **Which statuses:** `PREPARING` and `SCHEDULED`. `ONGOING`, `COMPLETED` and `CANCELLED` are refused (`SESSION_NOT_CANCELLABLE` for the last two, as now).
- **Which participants block it:** a `JOINED` row of any user other than the host (the host's own `JOINED` row, written at creation, does not count). The check runs inside the same transaction as the status change so a join racing the cancel cannot slip past (name the guard at pickup: a count read under the session row lock, or a compare-and-set; two threads, one cancel and one join).
- **Cancelling with pending rows:** `INVITED` and `REQUESTED` rows stay as they are. Nobody is told (see below).

## Notification use case

A standalone cancel notifies nobody today ("Standalone is unchanged" in `cancelSession`), and this ticket keeps that. Whether the people holding an `INVITED` or `REQUESTED` row should hear about the cancel is **not decided**: it is logged in `documentation/md/NOTIFICATION_USE_CASES.md`.

## Account lifecycle

`cancelSession` is an authenticated endpoint that already refuses a deactivated caller through the request filter (`getAccessState`); no new endpoint is added, so no new check. Pickup confirms this against `JwtAuthenticationFilter`.

## Consumer census (to run at pickup)

An existing endpoint gets a new refusal: grep `/cancel` and `cancelSession` in `modules/**`, `client/src`, `client/e2e/mocks` (the MSW cancel handler) and `matches-journey.spec.ts`. Known so far: the client hides the button for standalone sessions (CLIENT-SESSION-87 changes that), the group-session spec `SessionServiceImplSpec` cancel cases must keep passing, and the only server caller of `cancelSession` besides the controller is to be found by the grep.

## Client-visible error code

`SESSION_CANCEL_HAS_PARTICIPANTS` is a new `errorCode` the client shows: its en/vi copy is in CLIENT-SESSION-87 (filed alongside), per CLAUDE.md § API and the I18N rule.

**Out of scope:** letting a host with joined players cancel (that needs a notification to them, and there is no notification feature yet); a host removing a joined player (no such endpoint exists; the only way out for a player is leaving, until 15 minutes before the start, SESSION-65); cancelling an `ONGOING` standalone session; any change to a group session's cancel; telling `INVITED` / `REQUESTED` people about a cancel.

**Tests:** Spock cases in `SessionServiceImplSpec` (host with no other `JOINED` row cancels in `PREPARING` and in `SCHEDULED`; another user's `JOINED` row refuses with the new code; an `INVITED` and a `REQUESTED` row do not; `ONGOING` refuses; a group session is unaffected). An integration test in `server/src/test/java/com/sportconnect/integration/` for the boundary (a real request: cancel with a joined player answers 409 `SESSION_CANCEL_HAS_PARTICIPANTS`; a stranger and a non-host answer 403), and the race (a join and a cancel at once: either the cancel wins and the join is refused with `SESSION_CANCELLED`, or the join wins and the cancel is refused; never both).

## Implementation summary (2026-12-29)

**The approved design, restated.** No migration. `SessionParticipantRepository.existsBySessionIdAndStatusAndUserIdNot(sessionId, status, excludedUserId)` answers "has anyone other than the host joined" in one query. `cancelSession` loads the session with `findByIdForUpdate` (a `PESSIMISTIC_WRITE` read held to the commit, through the new private helper `findSessionForUpdateOrThrow`); the check order is: not found, `requireCanModify` (403 `SESSION_CREATOR_REQUIRED` for a non-host of a standalone session), `COMPLETED` or `CANCELLED` (409 `SESSION_NOT_CANCELLABLE`), and then, for a standalone session only, `ONGOING` (the same code, `status` in the params) and another user's `JOINED` row (409 `SESSION_CANCEL_HAS_PARTICIPANTS`, no params). A group session skips both new checks. `joinSession` and `approveParticipant`, the two writers of a standalone `JOINED` row after creation, take the same lock: the loser of a join and a cancel waits, then reads the winner's committed state (a cancel that loses is refused with the new code; a join that loses gets `SESSION_CANCELLED`). `INVITED`, `REQUESTED` and `LEFT` rows do not block. Nobody is notified of a standalone cancel; the open question is in `documentation/md/NOTIFICATION_USE_CASES.md` (SESSION-114).

**Built.** The repository method; the lock helper and the cancel rule in `SessionServiceImpl`; the lock in `joinSession` and `approveParticipant`; Javadoc on `SessionService.cancelSession`; the controller's summary and 409 text; `documentation/md/ERROR_CODES.md` (the new code, and `SESSION_NOT_CANCELLABLE` now also covers a standalone `ONGOING`); the `SERVER.md` release note.

**Diverged from the plan:** nothing in the design. Two things the plan did not say: (1) the ONGOING refusal reuses `SESSION_NOT_CANCELLABLE`, so the client's existing copy ("This session has already ended or been cancelled.") would read oddly for it; the client hides the button for `ONGOING`, so it shows only when a session starts between the page load and the click (noted for CLIENT-SESSION-87); (2) one existing Spock spec ("a system comment falls back to a neutral label...") calls `joinSession` without the word in its name, so it needed the new stub as well.

**Tests.**
- `SessionServiceImplSpec`: 7 new cases (cancel in `PREPARING` and in `SCHEDULED` with no other `JOINED`; refused with `SESSION_CANCEL_HAS_PARTICIPANTS` and nothing written; the check asks for `JOINED` and excludes the host; `ONGOING` refused before the players are read; a group session unaffected, `ONGOING` included; a non-host refused before the player check) and 39 existing join, approve and cancel specs re-stubbed for `findByIdForUpdate`. Session module: 1474 tests, 0 failed.
- `StandaloneSessionCancelIntegrationTest` (new, `server/src/test/java/com/sportconnect/integration/`, real MockMvc, real wiring, H2, Redis in a container): 8 tests: host cancels `SCHEDULED` and `PREPARING`; another user's `JOINED` row gives 409 `SESSION_CANCEL_HAS_PARTICIPANTS` and the status stays; `INVITED`, `REQUESTED` and `LEFT` rows do not block; `ONGOING` gives 409 `SESSION_NOT_CANCELLABLE` with `status`; a non-host gets 403; and two 25-round two-thread races behind a `CyclicBarrier`, the host's cancel against the player's join and against the host's approval of a pending request, which must never end with both succeeding (a cancelled session holding a joined player).
- **Mutation check (10 mutants, all killed; control run of the unmutated code passed through the same harness first):** the lock helper reading without a lock, `joinSession` without the lock, `approveParticipant` without the lock, `cancelSession` without the lock (all four killed by the race tests), the other-player check removed, the check asking for `REQUESTED`, the host not excluded, `ONGOING` cancellable, the new rules applied to a group session, the wrong error code. The first mutation run was invalid (the harness could not start Gradle, so every mutant "died" without a test running); it was caught by a control run and redone. For the join-lock mutant the failure was read: `cancel=200, join=200`, a cancelled session with a joined player.
- Full `:server:test`: 133 classes, 1690 tests, 1 failed: `GroupStatsResetIntegrationTest.movingTheDateEarlierPutsTheSessionsBackAndClearingDropsTheNodeWithoutTouchingAllTime` (an assertion on a group's statistics node, not on a cancel, join or approval; the test touches none of the changed paths). It passed twice in isolation (`--tests "*GroupStatsResetIntegrationTest"`, rc 0 both times); the full run took 11m 22s. Treated as a load-sensitive failure in a slow run, not reproduced, not proven harmless.

**N+1:** none (one `exists` query per cancel). **Account lifecycle:** no new endpoint; the existing request filter and `getAccessState` already refuse a deactivated caller on `POST /api/sessions/{id}/cancel`.

**Consumer census (final).** `POST /api/sessions/{id}/cancel`: the controller and the Spock specs (updated here); `SessionErrorCodesIntegrationTest` (compatible as-is, its two cancel cases pass); the client's `useCancelSession` and `ConfirmCancelSessionDialog` (group sessions only today, so compatible; the standalone button is **CLIENT-SESSION-87**, filed with this ticket); the MSW cancel handler `client/e2e/mocks/handlers/sessions.ts` and `matches-journey.spec.ts` (**CLIENT-SESSION-87**). No other module calls `cancelSession`.

**Not proven here:** PostgreSQL's own row-lock behaviour under `SELECT ... FOR UPDATE` and two real server instances (H2 and one JVM; no real-PostgreSQL race test was written), and `./gradlew :server:bootRun` against a real stack (not run). The client is untouched, so there is no visual-regression, e2e or `client/` baseline change: no client change.
