# SESSION-104 · Owner or admin puts a group member in or out of a SCHEDULED or PREPARING group session

**Status:** `DONE`
**Type:** New Feature
**Depends on:** none (the member's own join and leave are SESSION-1 and SESSION-65)
**Filed:** 2026-12-15, owner request: the people who run a group need to put a member on a session's list, or take them off it, without waiting for the member to do it. API only (owner, 2026-12-15): no client ticket is filed.

One call, `PUT /api/sessions/{sessionId}/participants/{userId}` with `{ "action": "IN" | "OUT" }`. The caller must be the owner or an admin of the group that owns the session; the session must be a group session in status `SCHEDULED` or `PREPARING`; the target must be an active member of that same group.

`IN` means join: the member ends `JOINED`, whatever the row was (none, `INVITED`, `REQUESTED`, `LEFT`), with no approval step; a member who is already `JOINED` answers 409. `OUT` means leave: `JOINED` becomes `LEFT`; a member who is not `JOINED` answers 409. The effects are those of the member's own join and leave (system comment, notifications, counters), because the same service steps run: "keep it as the manual join/leave" (owner). Nothing is checked about the session's capacity or the per-gender slots (an owner/admin override, owner 2026-12-15), and `OUT` **keeps** the 15-minute rule of SESSION-65, so the owner or admin cannot take a member off inside that window either.

**Scope change (owner, 2026-12-15, at pickup):** `OUT` used to skip the 15-minute rule; it now keeps it, because the leave runs exactly as the member's own leave. The error for a refused `OUT` is the one SESSION-65 already returns (no new code); pickup confirms its name and exact window (before the start time) in Phase 2.

**Errors** are coded (C12, `documentation/md/ERROR_HANDLING_DESIGN.md`): 404 `SESSION_NOT_FOUND`; 403 `GROUP_ADMIN_REQUIRED` for a caller who is not owner or admin of the session's group, **and for a deactivated caller** (an explicit `UserService.getActiveUserIds` check, as B35's picture endpoints do: do not rely on the request filter); a coded 409 when the session is a standalone session or is not `SCHEDULED` / `PREPARING`; a coded error when the target is not an **active** member of the group (a new interaction, so a deactivated target is excluded: CLAUDE.md, "display lookup vs new interaction"); 409 for `IN` when `JOINED` and for `OUT` when not `JOINED`. Exact code names are picked at pickup and registered in `ERROR_CODES.md`. The client has no consumer yet, so no `errors:codes` en/vi entry is added now (owner: API only); one is added if a client ever calls it.

**Resource access (CLAUDE.md):** availability first (the session exists and is a group session whose group is still active), then visibility (the caller is owner or admin of that group), in that order.

**Cross-checks left for pickup:** the creator rules (`SESSION_CREATOR_CANNOT_LEAVE`: can an admin put the creator `OUT`?); which participant counters, system comments and notifications the join and leave paths write, and that they name the right actor; the real-pipeline IT for the authorization boundary (CLAUDE.md): owner, admin, plain member, outsider, deactivated caller, deactivated target, a session of another group. Two calls at once for the same member (a lock or a compare-and-set on the participant row, per the Phase 3 "two at once" question).

**Out of scope:** standalone sessions, `ONGOING` and finished sessions, bulk calls (several members at once), any new notification, a client.

**Tests:** Spock for each branch above; an IT through the real pipeline for the boundary; a mutation check of the permission, the status gate, the active-member check, the two 409s and the 15-minute rule on `OUT` (kept, per the scope change above).

---

## Implementation summary (2026-12-15)

**Design as approved** (Phase 3): one call, `PUT /api/sessions/{sessionId}/participants/{userId}` with `{action: IN|OUT}`, `SessionService.setParticipant(sessionId, callerId, targetUserId, action)`. No migration, no table, no new status, no async work. The member's own join and leave steps are extracted into two private helpers (`recordJoined`, `leaveJoined`) that `joinSession`, `leaveSession` and the new method share, so the three cannot drift (the 340 existing `SessionServiceImplSpec` cases are the proof that members see no change). The session row is read under a write lock (`SessionRepository.findByIdForUpdate`) and the order of refusals is: 404 session or group gone, 403 deactivated caller / standalone session / not owner or admin, 409 status, 409 target not an active member, then the action.

**Built:** `ParticipantAction`, `SetParticipantRequest` (session-api), `SessionService.setParticipant`, `SessionServiceImpl.setParticipant` + the two helpers, `SessionRepository.findByIdForUpdate`, the controller mapping. New codes (registered in `ERROR_CODES.md`): `SESSION_PARTICIPANT_EDIT_NOT_ALLOWED`, `SESSION_TARGET_NOT_GROUP_MEMBER`, `SESSION_ALREADY_PARTICIPANT` (all 409); reused: `SESSION_NOT_FOUND`, `SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_NOT_PARTICIPANT`, `SESSION_LEAVE_TOO_LATE`.

**Differences from the ticket text (owner informed at the plan):**
- `OUT` **keeps** the 15-minute rule (scope change at pickup, 2026-12-15); the ticket said it skipped it.
- The admin code is the session module's `SESSION_GROUP_ADMIN_REQUIRED`, not the group module's `GROUP_ADMIN_REQUIRED`.
- A standalone session answers 403 `SESSION_GROUP_ADMIN_REQUIRED`, not a 409: a 409 would tell any user that a private standalone session exists.
- Because the target must be an active group member for `IN` **and** `OUT`, a former member's stale `JOINED` row cannot be removed by this call (the lists already hide it, rule 19c of the module guide).

**Cross-checks left at filing, answered:** the creator of a group session may be put `OUT` (only the standalone creator is barred from leaving); participant counts are derived by query, so no counter is written; the event and the system comment name the member (as `approveParticipant` does), which means the member put in or out is not told by the fan-out (logged in `NOTIFICATION_USE_CASES.md`, nothing built); an `IN` on a `REQUESTED` row does not send the "request approved" message.

**Two at once:** the session-row lock makes two admin calls on one session run one after the other (the second answers 409, no second event or comment). The member's own `joinSession` is not locked: an `IN` that loses the `unique_session_user` race to it is caught and answered 409 `SESSION_ALREADY_PARTICIPANT`.

**Consumer census:** a new path (approve and reject are POSTs with a suffix, no collision); `SessionServiceImpl` is the only implementer of `SessionService`; the client has no hook, MSW handler or type for it (API only, owner). No client ticket, no en/vi entries.

**Tests:** `SessionParticipantAdminSpec` (30 cases, every branch, every refusal proven to write nothing); `SessionParticipantAdminIntegrationTest` (19 cases through the real pipeline: owner, admin, plain member, outsider, admin of another group, deactivated admin, deactivated and former-member targets, a session of another group, standalone, every status, the 15-minute rule, two simultaneous INs on H2); `SessionParticipantPostgresRaceTest` (3 cases on a real PostgreSQL: two INs on a `LEFT` row, two OUTs on a `JOINED` row, an IN racing an OUT). **Mutation checks, 13 of 13 killed:** the row lock (killed by the PostgreSQL test, 2 cases), the inactive-group 404, the standalone refusal, the deactivated-caller check, the owner/admin check, the status gate, the target-membership check, the deactivated-target check, the two 409s, the 15-minute rule, the duplicate-key 409 and the IN event and comment. Honest notes: the deactivated-caller check and the duplicate-key catch are killed by the Spock spec only (the request filter refuses a deactivated token before the service in the IT, and the member's own join cannot be raced deterministically through MockMvc); the standalone refusal also ends in 403 through another path in the IT.

**Not run:** two real server instances; the member's own join racing the admin call on a real PostgreSQL; the client (none).
