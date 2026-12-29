# SESSION-114 · A standalone session can be cancelled by its host while nobody else has joined

**Status:** `TODO`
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
