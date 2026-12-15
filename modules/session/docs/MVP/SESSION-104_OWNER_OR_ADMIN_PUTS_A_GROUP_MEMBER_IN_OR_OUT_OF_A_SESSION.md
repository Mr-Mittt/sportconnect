# SESSION-104 · Owner or admin puts a group member in or out of a SCHEDULED or PREPARING group session

**Status:** `TODO`
**Type:** New Feature
**Depends on:** none (the member's own join and leave are SESSION-1 and SESSION-65)
**Filed:** 2026-12-15, owner request: the people who run a group need to put a member on a session's list, or take them off it, without waiting for the member to do it. API only (owner, 2026-12-15): no client ticket is filed.

One call, `PUT /api/sessions/{sessionId}/participants/{userId}` with `{ "action": "IN" | "OUT" }`. The caller must be the owner or an admin of the group that owns the session; the session must be a group session in status `SCHEDULED` or `PREPARING`; the target must be an active member of that same group.

`IN` means join: the member ends `JOINED`, whatever the row was (none, `INVITED`, `REQUESTED`, `LEFT`), with no approval step; a member who is already `JOINED` answers 409. `OUT` means leave: `JOINED` becomes `LEFT`; a member who is not `JOINED` answers 409. The effects are those of the member's own join and leave (system comment, notifications, counters), because the same service steps run: "keep it as the manual join/leave" (owner). Nothing is checked about the session's capacity or the per-gender slots (an owner/admin override, owner 2026-12-15), and `OUT` skips the 15-minute rule of SESSION-65 (owner, same day).

**Errors** are coded (C12, `documentation/md/ERROR_HANDLING_DESIGN.md`): 404 `SESSION_NOT_FOUND`; 403 `GROUP_ADMIN_REQUIRED` for a caller who is not owner or admin of the session's group, **and for a deactivated caller** (an explicit `UserService.getActiveUserIds` check, as B35's picture endpoints do: do not rely on the request filter); a coded 409 when the session is a standalone session or is not `SCHEDULED` / `PREPARING`; a coded error when the target is not an **active** member of the group (a new interaction, so a deactivated target is excluded: CLAUDE.md, "display lookup vs new interaction"); 409 for `IN` when `JOINED` and for `OUT` when not `JOINED`. Exact code names are picked at pickup and registered in `ERROR_CODES.md`. The client has no consumer yet, so no `errors:codes` en/vi entry is added now (owner: API only); one is added if a client ever calls it.

**Resource access (CLAUDE.md):** availability first (the session exists and is a group session whose group is still active), then visibility (the caller is owner or admin of that group), in that order.

**Cross-checks left for pickup:** the creator rules (`SESSION_CREATOR_CANNOT_LEAVE`: can an admin put the creator `OUT`?); which participant counters, system comments and notifications the join and leave paths write, and that they name the right actor; the real-pipeline IT for the authorization boundary (CLAUDE.md): owner, admin, plain member, outsider, deactivated caller, deactivated target, a session of another group. Two calls at once for the same member (a lock or a compare-and-set on the participant row, per the Phase 3 "two at once" question).

**Out of scope:** standalone sessions, `ONGOING` and finished sessions, bulk calls (several members at once), any new notification, a client.

**Tests:** Spock for each branch above; an IT through the real pipeline for the boundary; a mutation check of the permission, the status gate, the active-member check, the two 409s and the 15-minute skip.
