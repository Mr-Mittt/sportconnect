# B36 · Optional reason when an owner or admin declines a join request

**Status:** `DONE` (2026-12-17)
**Type:** Enhancement
**Depends on:** B21 (the `group.join_request.rejected` event; done)
**Filed:** 2026-12-17, from the `/workon client CLIENT-GROUP-NOTIF-1` scoping: the owner wants a declined requester to see an optional reason, as an invitee's reason already reaches the inviter (`group.invitation.declined`) and the host's reason reaches a session requester (NTF-8).

## What it does

`PUT /api/groups/join-requests/{requestId}/decline` takes an optional JSON body `{ "reason": "..." }` (a new `DeclineJoinRequestRequest`, `@Size(max = 500)`, the same shape and limit as `RejectInvitationRequest`; the body itself optional, like `rejectInvitation`, so today's callers keep working). A blank or missing reason is no reason.

- `GroupService.declineJoinRequest(requestId, adminUserId)` gains a `String reason` parameter (trimmed; blank becomes `null`).
- `GroupMembershipEventPublisher.joinRequestDecided` passes the reason as the event `message` for the declined case only (an approval never carries one); the existing consumer already stores `message` on the notification row.
- The reason is not stored on `group_join_requests` (the notification is its only home, as for an invitation's reason).

## Consumer census

- `GroupService.declineJoinRequest`: `GroupController`, `GroupServiceImpl`, `GroupServiceImplSpec`, `server/.../GroupControllerTest`: updated in this change.
- Client: `useDeclineJoinRequest` and `useGroupMembersTabData` call the endpoint with no body (compatible as-is, the body is optional); the MSW handler in `client/e2e/mocks/handlers/groups.ts` ignores a body (compatible). The dialog that asks for the reason is `CLIENT-GROUP-NOTIF-2`; the text is shown by `CLIENT-GROUP-NOTIF-1`.

## Edge cases

A reason longer than 500 characters is `400` (validation). Declining an already processed request is still `409 GROUP_JOIN_REQUEST_NOT_PENDING`, and a non-manager still `403 GROUP_ADMIN_REQUIRED`; neither writes an event. A deactivated caller is refused by the request gate as today.

## Out of scope

Storing the reason on the request, showing it anywhere but the notification, a reason on approval or on cancelling a request.

## Tests

Spock: the reason reaches the event (trimmed; blank is null; absent for an approval). `GroupControllerTest`: decline with and without a body, and a 501-character reason is `400`. A consumer integration check that the declined row carries the message (extend `GroupEventsConsumerIntegrationTest` if it does not already cover `join_request.rejected`).
