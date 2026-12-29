# Error codes registry

**Owner:** `modules/common` (C12). Every module adds its codes here when it converts throw sites (the Phase B audits in `ERROR_HANDLING_DESIGN.md`). Program design: `documentation/md/ERROR_HANDLING_DESIGN.md`.

## Wire contract

```json
{ "success": false, "message": "Widget must be at least 5",
  "errorCode": "WIDGET_TOO_SMALL", "errorParams": { "min": 5 },
  "data": null, "timestamp": "..." }
```

- `errorCode` and `errorParams` are omitted when null (success responses and un-coded errors serialize exactly as before C12).
- `message` is always the English fallback. The client looks up `errors:<CODE>`, then the category copy, then `message`.
- `data` is always null on an error. (Validation used to put its field map in `data`; C12 moved it to `errorParams.fields`. The only reader was one Spock assertion, updated in C12.)
- `errorParams` holds the values interpolated into `message`, so the client can interpolate them into its own copy. An empty map is sent as omitted.

## Category (derived from the HTTP status; never sent on the wire)

| Status | Category | Notes |
|---|---|---|
| 401 | `UNAUTHENTICATED` | **Status-only, no code.** The client reacts to the 401 itself (silent refresh, then `/login`). The 401 is written by `JwtAuthenticationEntryPoint` in the security filter chain, outside `GlobalExceptionHandler`. |
| 403 | `FORBIDDEN` | Visibility failed: the resource exists but the caller may not see it. |
| 404 | `NOT_FOUND` / `UNAVAILABLE` | Availability failed (soft-deleted, parent gone). See CLAUDE.md § Resource access. |
| 400 | `VALIDATION` | Malformed or invalid input. |
| 409 | `CONFLICT` | Well-formed request that clashes with current state. Thrown as `ConflictException`. |
| 429 | `RATE_LIMITED` | An allowance is used up (wrong passwords, a code asked for again too soon); `errorParams.seconds` is the wait. Thrown as `TooManyRequestsException` (U24). The client has no category copy for it yet: client ACCOUNT-6 adds it with the per-code copy. |
| 5xx | `INTERNAL` | Unexpected failure. |
| no response | `NETWORK` | Client-side only. |

## Naming rule

`<DOMAIN>_<REASON>`, upper snake case, stable once shipped (the client keys its copy on it): `EMAIL_ALREADY_REGISTERED`, `GROUP_NOT_FOUND`. A code names the *reason*, not the HTTP status. Params are named after what the message interpolates.

## How a module adds a code

1. Pick the exception that already gives the right status (`BadRequestException`, `ForbiddenException`, `NotFoundException`/`ResourceNotFoundException`, `ConflictException`, `UnauthorizedException`).
2. Throw the coded constructor: `new BadRequestException("WIDGET_TOO_SMALL", "Widget must be at least 5", Map.of("min", 5))`. For `ResourceNotFoundException` use `ResourceNotFoundException.coded(code, message, params)`; its constructor form would clash with the legacy `(String, String, Object)` one.
3. Keep `message` as the English text it was before.
4. Add a row below, with the module and the status.
5. Moving a site from 400 to 409 is a contract change: do the consumer census in that module's ticket.

## Registry

### common (framework-level, emitted by `GlobalExceptionHandler`)

| Code | Status | Params | When |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | `{fields: {<field>: <message>}}` | A `@Valid` request body failed bean validation. |
| `MISSING_PARAMETER` | 400 | `{param}` | A required `@RequestParam` was omitted. |
| `MALFORMED_REQUEST` | 400 | none | Unreadable body or an un-bindable path variable/parameter type. |
| `ACCESS_DENIED` | 403 | none | Spring Security denied the call (`@PreAuthorize`). |
| `ENDPOINT_NOT_FOUND` | 404 | none | No handler for the path. |
| `METHOD_NOT_ALLOWED` | 405 | none | Wrong HTTP method. |
| `NOT_ACCEPTABLE` | 406 | none | Unsatisfiable `Accept`. |
| `REQUEST_TOO_LARGE` | 413 | none | Body too large. |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | none | Wrong `Content-Type`. |
| `SERVICE_UNAVAILABLE` | 503 | none | Framework-reported unavailability. Also `ServiceUnavailableException` (A26): Keycloak (token endpoint, end-session) or the re-activation ticket store (Redis) is not answering; retryable, nothing was changed. `POST /api/auth/logout` answers it with the cookie kept, so the logout can be retried. |
| `INTERNAL_ERROR` | 5xx | none | Unhandled exception (catch-all) and other framework 5xx. The real cause is only in the server log. |

### Module codes

#### auth (A8, `AuthServiceImpl`, `AuthController`, `EmailVerificationService`, `PasswordResetService`)

| Code | Status | Params | When |
|---|---|---|---|
| `EMAIL_ALREADY_REGISTERED` | 409 | none | Was `POST /api/auth/register` (removed by A28) with an email that already exists (moved from 400 by A8). A26: also `POST /api/auth/callback` at the first sign-in when another account already holds the identity's email (the Keycloak session is ended). U26: also `POST /api/users/me/email-change-code` and `PUT /api/users/me/email` (409) when another account holds the new address, by the A35 rule (dots, `+tag` and `googlemail.com` of a Gmail address count), in the `users` table or in Keycloak, or when Keycloak refuses the update as a duplicate. |
| `INVALID_CREDENTIALS` | 401 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/login`: wrong password, unknown email, or a deactivated account (indistinguishable by design). |
| `REFRESH_TOKEN_MISSING` | 401 | none | `POST /api/auth/refresh` without the refresh cookie. |
| `REFRESH_TOKEN_INVALID` | 401 | none | **No longer returned (A26).** It was `POST /api/auth/refresh` with a token not in the legacy store; Keycloak answers `invalid_grant` for a never-issued token and an expired one alike, so both are `REFRESH_TOKEN_EXPIRED_OR_REVOKED` now. Kept registered because the client has copy for it. |
| `REFRESH_TOKEN_EXPIRED_OR_REVOKED` | 401 | none | `POST /api/auth/refresh` with a refresh token Keycloak no longer honours (unknown, expired, or its session ended; A26). Also what a refresh gets when its user was deactivated or never provisioned (A9, A26: the session is ended): the generic "logged out, log in again", never `ACCOUNT_DEACTIVATED`, never a 404. |
| `ACCOUNT_DEACTIVATED` | 401 | `reactivationTicket` (A26) | `POST /api/auth/callback` when a deactivated account signed in with a **password** (a social sign-in re-activates it automatically): no tokens, no cookie, and `errorParams.reactivationTicket`, a one-time ticket valid 5 minutes that the client sends to `POST /api/auth/reactivate` (confirm) or `/reactivate/cancel` (decline). The legacy `POST /api/auth/login` (A9, retired by A28) still answers it for the correct credentials, without a ticket. Never returned by refresh. |
| `AUTH_CODE_INVALID` | 401 | none | A26: `POST /api/auth/callback` with an authorization code or PKCE verifier Keycloak refuses (unknown, already used, expired, wrong verifier). The client restarts the sign-in. |
| `REACTIVATION_TICKET_INVALID` | 401 | none | A26: `POST /api/auth/reactivate` with a ticket that is unknown, expired, already used, or whose parked Keycloak session has ended. One code for all of them, so tickets cannot be probed. The client restarts the sign-in. `/reactivate/cancel` never returns it (always 200). |
| `VERIFICATION_TOKEN_INVALID` | 404 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/verify-email` with an unknown token. |
| `EMAIL_ALREADY_VERIFIED` | 400 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/verify-email` with an already-used token. |
| `VERIFICATION_TOKEN_EXPIRED` | 400 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/verify-email` with an expired token. |
| `RESET_TOKEN_INVALID` | 404 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/reset-password` with an unknown token. Also (A21) the one generic answer of `POST /api/auth/reset-password/validate` for an unknown, used **or** expired token. |
| `RESET_TOKEN_USED` | 400 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/reset-password` with an already-used token. |
| `RESET_TOKEN_EXPIRED` | 400 | none | **No longer returned (A28):** the endpoint is gone (Keycloak owns this flow); the client copy was removed. Was: `POST /api/auth/reset-password` with an expired token. |

The 401 written by `JwtAuthenticationEntryPoint` (missing/invalid access token) deliberately has **no code** (C12 decision; A8 left its text unchanged).


#### user (U21, `UserServiceImpl`, `UserPreferenceServiceImpl`, `UserFriendServiceImpl`)

| Code | Status | Params | When |
|---|---|---|---|
| `USER_PROFILE_NOT_OWNED` | 403 | none | `PUT /api/users/{id}/profile` for someone else's id. |
| `HEIGHT_OUT_OF_RANGE` | 400 | `{min: 50, max: 300}` | Profile update, `heightCm` outside the range. |
| `WEIGHT_OUT_OF_RANGE` | 400 | `{min: 20, max: 300}` | Profile update, `weightKg` outside the range. |
| `SHOE_SIZE_OUT_OF_RANGE` | 400 | `{min: 10, max: 500}` | Profile update, `shoeSizeMm` outside the range (millimetres since U21; the field was `shoeSizeCm`). |
| `GENDER_INVALID` | 400 | `{allowed: ["MALE", "FEMALE"]}` | Profile update, `gender` not exactly one of the allowed values. |
| `LANGUAGE_UNKNOWN` | 400 | `{language}` | Preferences update, or register, with a language code that is unknown or inactive. |
| `PHONE_ALREADY_USED` | 409 | none | U23: register or profile update with a phone number another account already holds. Compared after normalisation to E.164, so `0901234567` and `+84901234567` collide; a database unique violation from a race maps to the same code. |
| `INVALID_PHONE_NUMBER` | 400 | none | U23: the legacy password register (`POST /api/auth/register`) with a phone that does not parse or is not a valid number (numbers without a `+` are read as Vietnamese). U25: no longer returned by profile update or first sign-in - those save the text with `phoneStatus` INVALID. |
| `FIRST_NAME_REQUIRED` | 400 | none | U32: `PUT /api/users/{id}/profile` with a `firstName` that is sent but blank (empty or only spaces); nothing is saved. An absent `firstName` is fine. |
| `IDENTIFIER_REQUIRED` | 400 | none | U23: the account would be left with neither an email nor a phone number (clearing the only phone of an email-less account, or creating a user with neither). |
| `LOCATION_INCOMPLETE` | 400 | none | Register with only one of latitude/longitude. |
| `LOCATION_OUT_OF_RANGE` | 400 | none | Register with a coordinate outside -90..90 / -180..180. |
| `CURRENT_PASSWORD_INCORRECT` | 400 | none | `PUT /api/users/me/password` or `POST /api/users/me/deactivate` with a current password Keycloak does not accept (U24: also the answer for an account that has no password, e.g. Google-only; it then confirms with the emailed code). |
| `CONFIRMATION_REQUIRED` | 400 | none | U24: `POST /api/users/me/deactivate` or `PUT /api/users/me/password` with neither proof (`currentPassword`, `verificationCode`) or with both. |
| `VERIFICATION_CODE_INVALID` | 400 | `purpose` | U24: the emailed code is wrong (fewer than 5 wrong tries so far). `purpose` (ACCOUNT-7) is the code's purpose (`DEACTIVATE`, `CHANGE_PASSWORD`, `CHANGE_EMAIL`, `NEW_EMAIL`), so `PUT /api/users/me/email`, which takes two codes, says which one failed. Not interpolated into any copy. |
| `VERIFICATION_CODE_EXPIRED` | 400 | `purpose` | U24 (`purpose` as on `VERIFICATION_CODE_INVALID`): no code is pending for that purpose (never asked for, older than 15 minutes, already used, or asked for a different purpose). |
| `VERIFICATION_CODE_ATTEMPTS_EXCEEDED` | 400 | `purpose` | U24 (`purpose` as on `VERIFICATION_CODE_INVALID`): the 5th wrong try; the code is burned and a new one must be requested. |
| `VERIFICATION_EMAIL_UNAVAILABLE` | 400 | none | U24: `POST /api/users/me/confirmation-code` for an account with no email to send to (phone-only). |
| `NEW_EMAIL_SAME_AS_CURRENT` | 400 | none | U26: `POST /api/users/me/email-change-code` or `PUT /api/users/me/email` with the address the account already has (any case), or (ACCOUNT-7) a re-spelling of it that the A35 rule reads as the same mailbox: dots or `+tag` on a Gmail address, `googlemail.com`. |
| `NEW_EMAIL_CODE_LIMIT_REACHED` | 429 | `{seconds}` | U26: `POST /api/users/me/email-change-code` after `app.user.new-email-daily-limit` (10) codes mailed to addresses the caller named in 24 hours; `seconds` until the window frees. The 60 s resend rule is `VERIFICATION_RESEND_TOO_SOON`. |
| `NEW_PASSWORD_REJECTED` | 400 | none | U24: `PUT /api/users/me/password`, the realm password policy refused the new value (nothing changed). |
| `VERIFICATION_RESEND_TOO_SOON` | 429 | `{seconds}` | U24: `POST /api/users/me/confirmation-code` less than 60 seconds after the previous one for that purpose. U26: also `POST /api/users/me/email-change-code`. |
| `PASSWORD_ATTEMPTS_EXCEEDED` | 429 | `{seconds}` | U24: 5 wrong current passwords within 15 minutes; Keycloak is not asked again until the window frees (the emailed code still works). |
| `SEARCH_KEYWORD_TOO_SHORT` | 400 | `{min: 2}` | `GET /api/users/search` with fewer than 2 characters after trimming. |
| `FRIEND_REQUEST_SELF` | 400 | none | Friend request addressed to the caller. |
| `USER_NOT_FOUND` | 404 | none | Friend request whose receiver does not exist or is deactivated. Other user lookups stay un-coded (category copy). |
| `FRIEND_REQUEST_NOT_FOUND` | 404 | none | Accept, decline or cancel of a request that does not exist or is not the caller's to act on. |
| `ALREADY_FRIENDS` | 409 | none | Friend request to an existing friend (moved from 400 by U21). |
| `FRIEND_REQUEST_ALREADY_PENDING` | 409 | none | Friend request while the caller's own request is still pending (moved from 400 by U21). |
| `FRIEND_REQUEST_NOT_PENDING` | 409 | none | Accept, decline or cancel of a request that is no longer pending (moved from 400 by U21). |
| `NOT_FRIENDS` | 409 | none | Unfriend someone who is not a friend (moved from 400 by U21). |

#### sport (A25, `UserSportProfileServiceImpl`, `SportServiceImpl`, `SportController`; user-reachable errors only)

| Code | Status | Params | When |
|---|---|---|---|
| `SPORT_PROFILE_ALREADY_EXISTS` | 409 | `{sportName}` | `POST /api/sports/profiles` (create, or resume) while the caller already holds an active profile for the sport (moved from 400 by A25). |
| `PROFILE_NOT_RESUMABLE` | 400 | `{sportName}` | Create with `isResume: true` when the caller has no deactivated profile for the sport. |
| `PROFILE_ATTRIBUTES_TOO_LARGE` | 400 | `{maxBytes: 4096}` | Create or update where the filtered `attributes` exceed 4 KB. Backend/diagnostic code: the client shows the generic message, no dedicated copy. |
| `PROFILE_ATTRIBUTES_INVALID` | 400 | none | `attributes` cannot be serialized (defensive; effectively unreachable). |
| `SPORT_PROFILE_NOT_OWNED` | 403 | none | View, update or delete of another user's sport profile. |
| `SPORT_PROFILE_NOT_FOUND` | 404 | none | Profile by id, or the caller's profile for a sport, missing or soft-deleted (get, update, delete). |
| `SPORT_NOT_FOUND` | 404 | none | A missing or deactivated sport on a user-reachable path: `GET /api/sports/{id}`, the user schema reads, and creating a profile. Also emitted on the same lookup for `location`, `session` and `group` creates. |
| `SPORT_RESULT_SCHEMA_INVALID` | 400 | none | SESSION-50, admin-only: `PUT /api/sports/{id}/result-schema` with a document over 16 KB, not serialisable, or a `maxRecords` outside 1 to 500. SESSION-84 adds the statistics side: a `record.scoreboard.config` that is not an object keyed by stats of the record type's catalog, an `enabled` that is not a boolean, a bad `when` or `combine` of `config.sessions`, or a **formula listed in `columns` whose operand is disabled** (`winRate` listed while `games` has `enabled: false`); the message names the path and the stat. Backend/diagnostic code: the admin screen (SPORT-18) shows the message. |

Not coded by A25 (admin-only, no localization needed): duplicate sport name, the admin sport create/update/delete and schema `PUT`/`/all` 404s, and the `common.attributes` schema validators. Bean-validation failures on the profile body use `VALIDATION_FAILED`. The group-create gate `You must have a sport profile for this sport to create a group` is a group error (A11).

Not coded by U21: the generic `User not found with id …` 404s (lookups, profile, password and preferences for a missing or deactivated caller use the category copy), and the three `ReferenceService.requireValidSelection` 400s (country/region selection), which REF-5 coded (§ reference).
#### group (A11, `GroupServiceImpl`, `GroupController`)

A11 also moved statuses: owner/admin/member/invitee permission failures went 400 → 403, state conflicts 400 → 409, and "Group no longer exists" 400 → 404 (consumer census in the ticket). The three 403 owner/admin/member codes are distinct on the wire but the client shows the same copy for each.

| Code | Status | Params | When |
|---|---|---|---|
| `GROUP_NOT_FOUND` | 404 | none | Any group-scoped call for a group that does not exist or is no longer active (including cancelling a join request or invitation of a deleted group, moved from 400 by A11). |
| `GROUP_INVITATION_NOT_FOUND` | 404 | none | Approve, decline, accept, reject or cancel of an invitation that does not exist. |
| `GROUP_JOIN_REQUEST_NOT_FOUND` | 404 | none | Accept, decline or cancel of a join request that does not exist. |
| `GROUP_MEMBER_NOT_FOUND` | 404 | none | Role change or ownership transfer targeting someone who is not a member; naming a Treasurer who is not an active member (B29). |
| `GROUP_POST_NOT_FOUND` | 404 | none | Pinning a post that does not exist. |
| `GROUP_PRIVATE` | 403 | none | `GET /api/groups/{id}` for a private group by a non-member (moved from 400 by A11). |
| `GROUP_ADMIN_REQUIRED` | 403 | none | A write or admin read needing owner or admin (update, add/remove member, accept/decline join requests, pin/unpin, approve/decline invitations, view invitations). Moved from 400 by A11. |
| `GROUP_OWNER_REQUIRED` | 403 | none | A write needing the owner (delete, change a role, transfer ownership, update settings or recurrence). Moved from 400 by A11. |
| `GROUP_MEMBER_REQUIRED` | 403 | none | A member-only read or action (settings, recurrence, pinned posts, send invitation, own sent invitations). Moved from 400 by A11. |
| `GROUP_INVITEE_ONLY` | 403 | none | Accept or reject an invitation addressed to someone else. |
| `GROUP_REQUESTER_ONLY` | 403 | none | Cancel a join request that is not the caller's. |
| `GROUP_INVITER_ONLY` | 403 | none | Cancel an invitation the caller did not send. |
| `GROUP_MEMBER_INVITES_DISABLED` | 403 | none | A member invites someone while the group disallows member invitations. |
| `GROUP_NAME_TAKEN` | 409 | none | Create or update where another group already holds the name (moved from 400 by A11). |
| `GROUP_ALREADY_MEMBER` | 409 | none | Join request, invitation or add-member for someone who is already a member (moved from 400 by A11). |
| `GROUP_JOIN_REQUEST_ALREADY_PENDING` | 409 | none | A second pending join request for the same group. |
| `GROUP_INVITATION_ALREADY_PENDING` | 409 | none | Add-member for someone who already has a pending invitation. |
| `GROUP_JOIN_REQUEST_NOT_PENDING` | 409 | none | Accept, decline or cancel of a join request that is no longer pending. |
| `GROUP_INVITATION_NOT_PENDING` | 409 | none | Approve, decline, accept, reject or cancel of an invitation that is not in the required state. |
| `GROUP_POST_ALREADY_PINNED` | 409 | none | Pinning a post that is already pinned. |
| `GROUP_FUND_TREASURER_CANNOT_LEAVE` | 409 | none | The group fund's Treasurer calls leave (B29). The owner must change the Treasurer first. |
| `GROUP_FUND_TREASURER_CANNOT_BE_REMOVED` | 409 | none | Removing the group fund's Treasurer from the group (B29). |
| `GROUP_FUND_MEMBER_HAS_OPEN_TASKS` | 409 | none | A member with an `OPEN` or `DONE` group fund task, as author or assignee, leaves or is removed (B29). |
| `GROUP_FUND_TREASURER_ONLY` | 403 | none | A write to the fund's payment details (text, QR attach or remove) by anyone but the Treasurer: the owner, an admin, a plain member, or a Treasurer whose account is deactivated (B37). Checked after `GROUP_MEMBER_REQUIRED` and `GROUP_FUND_NOT_SET_UP`. |
| `GROUP_FUND_PAYMENT_FIELD_TOO_LONG` | 400 | `{field, max}` | A payment detail is longer than its limit once cleaned: `bankName` 100, `accountNumber` 50, `accountHolder` 100, `note` 500 (B37). `field` is the request field's name. |
| `GROUP_FUND_TASK_EDIT_NOT_ALLOWED` | 409 | none | The author changed the amount or the message of a fund task that is no longer `OPEN` (B30, owner 2026-12-11: they are what the assignee answered to). The deadline can still change. The client shows the copy and reloads the task. |
| `GROUP_FUND_TASK_STATE_CHANGED` | 409 | none | A fund task action (done, decline, verify, reject, cancel, edit) lost to another change, or the task is no longer in a status that allows it (B30). The client reloads the task. |
| `GROUP_FUND_TREASURER_INACTIVE` | 409 | none | A member asks the fund for money (OutFlow) while the Treasurer's account is deactivated (B30). |
| `GROUP_FUND_REMIND_NOT_ALLOWED` | 409 | none | Remind on a task that cannot be reminded now (not `OPEN` or `DONE`, or author equals assignee) (B30). |
| `GROUP_FUND_NOT_ENABLED` | 404 | none | Any fund task read or write while the group's fund is disabled or was never set up (B30). |
| `GROUP_FUND_TASK_NOT_FOUND` | 404 | none | A task id that does not exist in this group (B30). |
| `GROUP_FUND_TASK_FORBIDDEN` | 403 | none | A task the caller is neither the author nor the assignee of (B30); owners and admins get no exception. |
| `GROUP_FUND_TASK_ACTION_FORBIDDEN` | 403 | none | The caller is a party to the task but not the one this action belongs to, e.g. the author marks it done (B30). |
| `GROUP_FUND_NOT_TREASURER` | 403 | none | Creating an InFlow or a direct expense as someone other than the Treasurer (B30). |
| `GROUP_FUND_NOT_SET_UP` | 409 | none | Disabling the group fund or changing its Treasurer before the fund was ever enabled (B29). |
| `GROUP_SPORT_PROFILE_REQUIRED` | 400 | none | Create a group without an active sport profile for the sport. |
| `GROUP_GEO_REQUIRED` | 400 | none | Create a group with no country and region sent when the owner's profile has none (B25). |
| `GROUP_GEO_INCOMPLETE` | 400 | none | Create or update a group sending only one of `countryId` and `regionId` (B25). A wrong pair is `COUNTRY_UNKNOWN` / `REGION_UNKNOWN` (reference). |
| `GROUP_NOT_FRIENDS` | 400 | none | Invite or add someone who is not a friend. |
| `GROUP_OWNER_CANNOT_LEAVE` | 400 | none | The owner calls leave without transferring ownership first. |
| `GROUP_OWNER_CANNOT_BE_REMOVED` | 400 | none | Removing the owner from the group. |
| `GROUP_OWNER_ROLE_PROTECTED` | 400 | none | Changing the owner's role, or assigning the owner role through the role endpoint. |
| `GROUP_MEMBER_CAPACITY_REACHED` | 400 | `{max}` | A join, invite acceptance or add-member that would exceed the group type's member cap. |
| `GROUP_PIN_LIMIT_REACHED` | 400 | `{max: 10}` | Pinning an eleventh post. |
| `GROUP_POST_NOT_PINNABLE` | 400 | none | Pinning a post from another group, or one that is not a `GROUP_POST`. |
| `GROUP_FUND_ASSIGNEE_INVALID` | 400 | `{userIds}` | An InFlow names an assignee who is not an active member, or names one twice; the whole request is refused (B30). |
| `GROUP_FUND_DEADLINE_IN_PAST` | 400 | none | A task created or edited with a deadline already past (B30). |
| `GROUP_FUND_MESSAGE_REQUIRED` | 400 | none | A direct expense with no message (B30). |
| `GROUP_FUND_FILTER_INVALID` | 400 | none | The task list's `as` is not `assignee` or `author`, or a `status` is unknown (B30). |
| `GROUP_FUND_TREASURER_REQUIRED` | 400 | none | The first enable of the group fund names no Treasurer (B29). |
| `GROUP_RECURRENCE_LOCATION_SPORT_MISMATCH` | 400 | none | Saving a group session recurrence configuration (`POST`/`PUT /api/sessions/group/{id}/recurrences`, SESSION-GROUP-4) whose location's sport differs from the group's. (Until GROUP-1 it was also returned by the removed `PUT /api/groups/{id}/recurrence`.) |

Not coded by A11: the internal seed or data lookups (group owner role, member role, admin role, default group type, group type, group settings, group owner, current-owner membership), which use the category copy, and `Group has no sport set — cannot validate a sport-specific location` (defensive, effectively unreachable). `getGroup` of a missing group, and all other group lookups by id, use `GROUP_NOT_FOUND`.

#### post (A18, `PostServiceImpl`, `CommentServiceImpl`, `HashtagServiceImpl`, `PostGate`)

A18 moved statuses the same way A11 did: permission failures 400 → 403, "already liked / not liked" and "second active broadcast" 400 → 409. The session comment proxy (`SessionService.createSessionComment` and friends) reaches the same comment and like codes. `ResourceGate` gained a coded `require(...)` overload for the gate's 404/403 pair.

| Code | Status | Params | When |
|---|---|---|---|
| `POST_NOT_FOUND` | 404 | none | Any post-scoped call for a post that does not exist, is soft-deleted, has an inactive group, or is a `SESSION_POST` reached through `/api/posts/**` (get, update, delete, extend broadcast, like, unlike, comment on it, hashtag extraction, and the session-post prechecks). |
| `POST_FORBIDDEN` | 403 | none | The post exists but the caller may not see it (private or friends-only `USER_FEED` post, group post for a non-member): get, like, unlike, comment, list comments, like or unlike one of its comments. |
| `POST_GROUP_MEMBER_REQUIRED` | 403 | none | `GET /api/posts/group/{id}` by a non-member; creating a `GROUP_POST` in a group the caller is not in (moved from 400 by A18). |
| `POST_BROADCAST_ADMIN_REQUIRED` | 403 | none | Creating or extending a `GROUP_BROADCAST` without being owner or admin (moved from 400 by A18). |
| `POST_EDIT_FORBIDDEN` | 403 | none | `PUT /api/posts/{id}` by someone who is neither the author nor (for a broadcast) a group moderator (moved from 400 by A18). |
| `POST_DELETE_FORBIDDEN` | 403 | none | `DELETE /api/posts/{id}` by someone who is neither the author nor a group moderator (moved from 400 by A18). |
| `POST_TYPE_NOT_CREATABLE` | 400 | `{postType}` | Creating a `GROUP_SYSTEM` or `SESSION_POST` post directly. Diagnostic: the client never offers these. |
| `POST_TYPE_NOT_EDITABLE` | 400 | `{postType}` | Editing a `GROUP_SYSTEM` or `SESSION_POST` post. Diagnostic. |
| `POST_TYPE_NOT_DELETABLE` | 400 | `{postType}` | Deleting a `GROUP_SYSTEM` or `SESSION_POST` post. Diagnostic. |
| `POST_FEED_CURSOR_INVALID` | 400 | `{topId, bottomId}` | `GET /api/posts/feed`, `GET /api/posts/group/{groupId}` or `GET /api/posts/mine` with only one of `topId` / `bottomId`, or `topId` below `bottomId` (B8, B10). Diagnostic: the client sends the markers the server returned, so it never produces this. |
| `POST_SPORT_PROFILE_REQUIRED` | 400 | `{sportId}` | `POST /api/posts` (and an edit that changes the sport) on a `USER_FEED` post that names a sport the author has no active profile for, or whose sport is inactive (B9; same rule as `GROUP_SPORT_PROFILE_REQUIRED`). |
| `POST_CONTENT_REQUIRED` | 400 | none | `POST /api/posts` or `PUT /api/posts/{id}` whose text is missing or blank and whose post has no picture after the request (B13 delta, 2026-12-26: a post may have pictures and no text; the text is then stored as an empty string). |
| `POST_MEDIA_LIMIT` | 400 | `{max}` | `POST /api/posts` or `PUT /api/posts/{id}` with more than 10 `mediaIds` (B13). |
| `POST_MEDIA_NOT_ALLOWED` | 400 | `{reason}` (`mediaUrls`, `postType` with `postType`, or `duplicate`) | A post request with raw `mediaUrls`, with `mediaIds` on a `GROUP_BROADCAST`, or with a null or repeated picture id (B13). A picture that is missing, not confirmed, another user's or already used is the media module's own `MEDIA_*` code. |
| `POST_CHANGED_RETRY` | 409 | none | `PUT /api/posts/{id}` that moved pictures for a sport or picture list the post no longer has, because another edit saved first; nothing was saved and the pictures are put back. Reload the post and send the edit again (B13). |
| `POST_TARGET_NOT_ALLOWED` | 400 | `{postType}` or none | `POST /api/posts` with `targetCountryId` / `targetRegionId` on a post that is not a public `USER_FEED` post with a sport (B9). A bad country/region pair itself is the reference domain's `REGION_COUNTRY_REQUIRED`, `COUNTRY_UNKNOWN` or `REGION_UNKNOWN`. |
| `POST_GROUP_NOT_ALLOWED` | 400 | none | Creating a `USER_FEED` post with a `groupId`. |
| `POST_GROUP_ID_REQUIRED` | 400 | none | Creating a `GROUP_POST` or `GROUP_BROADCAST` without a `groupId`. |
| `POST_BROADCAST_ALREADY_ACTIVE` | 409 | none | Creating a broadcast while the group already has an active one (moved from 400 by A18). |
| `POST_BROADCAST_END_TIME_PAST` | 400 | none | Creating or extending a broadcast with an end time that is not in the future. |
| `POST_NOT_BROADCAST` | 400 | none | `PATCH /api/posts/{id}/broadcast-end-time` on a post that is not a `GROUP_BROADCAST`. |
| `POST_ALREADY_LIKED` | 409 | none | Liking a post the caller already liked (moved from 400 by A18). Also on the session post like route. |
| `POST_NOT_LIKED` | 409 | none | Unliking a post the caller has not liked (moved from 400 by A18). Also on the session post like route. |
| `COMMENT_NOT_FOUND` | 404 | none | Delete, like or unlike of a comment that does not exist, is soft-deleted, or belongs to a different post than the session route names. |
| `COMMENT_PARENT_NOT_FOUND` | 404 | none | Replying to a parent comment that does not exist. |
| `COMMENT_SYSTEM_READONLY` | 400 | `{action: reply\|like\|delete}` | Replying to, liking, unliking or deleting a system comment (session joins and leaves). |
| `COMMENT_DELETE_FORBIDDEN` | 403 | none | Deleting someone else's comment (moved from 400 by A18). |
| `COMMENT_ALREADY_LIKED` | 409 | none | Liking a comment the caller already liked (moved from 400 by A18). |
| `COMMENT_NOT_LIKED` | 409 | none | Unliking a comment the caller has not liked (moved from 400 by A18). |

Not coded by A18: none of the post-module sites are left un-coded. Bean-validation failures on post and comment bodies use `VALIDATION_FAILED`. A deactivated caller gets no special answer from any of these endpoints (U12 known gap, no check added).

#### session (SESSION-45, `SessionServiceImpl`, `SessionController`, `SessionGate`, `SessionDetailGate`)

SESSION-45 moved statuses the same way A11 and A18 did: permission failures 400 → 403, state conflicts 400 → 409, a missing pending join request 400 → 404. The session comment proxy reaches the post `COMMENT_*`/`POST_*` codes as well (see § post).

| Code | Status | Params | When |
|---|---|---|---|
| `SESSION_NOT_FOUND` | 404 | none | Any session-scoped call (detail, comments, likes, join, leave, cancel, update, approve, reject) for a session that does not exist, or whose parent group is no longer active (gate paths). |
| `SESSION_JOIN_REQUEST_NOT_FOUND` | 404 | none | Approve or reject for a user with no `REQUESTED` participant row (moved from 400 by SESSION-45). |
| `SESSION_FORBIDDEN` | 403 | none | The session exists but the caller may not see it: `GET /api/sessions/{id}` and `GET /api/sessions/{id}/participants` (`SessionDetailGate`: a group session needs membership, a private standalone session needs a `JOINED`, `REQUESTED` or `INVITED` row; SESSION-69 added the participants list), `POST /api/sessions/{id}/join` on a private standalone session by someone with no such row (SESSION-69), and the comments/likes routes (`SessionGate`). |
| `SESSION_GROUP_MEMBER_REQUIRED` | 403 | none | `GET /api/sessions/group/{id}` by a non-member; joining a group session as a non-member (moved from 400); sharing a group session as a non-member (SESSION-GROUP-3); **creating a group session as a non-member** (SESSION-GROUP-1: any member may create one, so this replaces `SESSION_GROUP_ADMIN_REQUIRED` on create). |
| `SESSION_GROUP_ADMIN_REQUIRED` | 403 | none | Modifying, cancelling, approving or rejecting on a group session without being group owner or admin **or its creator while still a member of the group** (SESSION-GROUP-1; a creator who left the group loses the right). Moved from 400. Creating a group session no longer returns it (see `SESSION_GROUP_MEMBER_REQUIRED`). **SESSION-104:** also `PUT /api/sessions/{id}/participants/{userId}` by anyone who is not an active owner or admin of the session's group (a plain member, an outsider, a deactivated caller), and on any standalone session (nobody can be its group's admin; the same answer tells a stranger nothing about a private session). |
| `SESSION_IMPORT_INVALID` | 400 | `reason` (`REQUEST_INCOMPLETE`, `SESSION_COUNT` with `max`, `LOCATION_TIMEZONE`, `SESSION_INCOMPLETE`, `END_NOT_AFTER_START`, `GAME_COUNT` with `max`, `SIDE_SIZE` with `max`, `NAME_BLANK`, `DUPLICATE_PLAYER`), `title`, `game` when the reason is about one | `POST /api/sessions/import[/preview]` (SESSION-70, admin): the request itself is wrong: no group, location or sessions, more than 100 sessions, a location with no timezone, a session with no title or date or times, an end not after the start, no games or more than the sport's `maxRecords`, a side with no player or more than the sport's `playersPerSide.max`, a blank name, the same member twice in one game. The client shows its own copy per `reason`. |
| `SESSION_IMPORT_UNRESOLVED_NAMES` | 409 | `names` (the names left) | `POST /api/sessions/import` (SESSION-70): a name matched no active member of the group, or several, and no alias settled it. Nothing was written. The preview lists the same names with their candidates and never fails for this. |
| `SESSION_IMPORT_HOST_NOT_MEMBER` | 400 | none | `POST /api/sessions/import[/preview]` (SESSION-70): the chosen host is not an active member of the group (the default host is the group's owner). |
| `SESSION_IMPORT_ALIAS_NOT_MEMBER` | 400 | `name` | `POST /api/sessions/import[/preview]` (SESSION-70): the member an alias names is not an active member of the group. |
| `SESSION_IMPORT_NOT_FINISHED` | 400 | `title` | `POST /api/sessions/import[/preview]` (SESSION-70): a session's end is not in the past; only finished sessions can be imported. |
| `SESSION_CREATOR_REQUIRED` | 403 | none | Modifying, cancelling, approving or rejecting on a standalone session without being its creator (moved from 400). |
| `SESSION_CANCELLED` | 409 | none | Join, approve or reject on a cancelled session (moved from 400). |
| `SESSION_NOT_CANCELLABLE` | 409 | `{status}` | Cancelling a session that is already `COMPLETED` or `CANCELLED` (moved from 400); also a standalone session that is `ONGOING` (SESSION-114). |
| `SESSION_CANCEL_HAS_PARTICIPANTS` | 409 | none | `POST /api/sessions/{id}/cancel` on a standalone session while a user other than the host is `JOINED` (SESSION-114; `INVITED` and `REQUESTED` rows do not count; a group session is not subject to it). The client copy is CLIENT-SESSION-87. |
| `SESSION_NOT_PREPARING` | 409 | `{status}` | `PUT /api/sessions/{id}` on a session that is not `PREPARING`: the whole call is refused, no field is editable once it is `SCHEDULED` or later (SESSION-46; before it only `locationId`/`feeType` were locked). Also `POST /api/sessions/{id}/schedule` on a session that is not `PREPARING`. |
| `SESSION_NOT_PARTICIPANT` | 409 | none | Leaving a session the caller has no active participant row in (moved from 400). Also `PUT /api/sessions/{id}/participants/{userId}` with `OUT` when the member's row is not `JOINED` (SESSION-104). |
| `SESSION_CREATOR_CANNOT_LEAVE` | 400 | none | The creator of a standalone session calls leave (cancel is their way out). |
| `SESSION_LEAVE_TOO_LATE` | 409 | `{cutoffAt}` (ISO-8601 instant) | A `JOINED` participant calls leave later than 15 minutes before `scheduledStart`, in any session status (`CANCELLED` included) and for group sessions too (SESSION-65). Declining an invitation (`INVITED`) and cancelling a request (`REQUESTED`) are not subject to it. Also returned for an owner/admin's `OUT` on someone else (SESSION-104: the 15-minute rule applies to the call as to the member). |
| `SESSION_PARTICIPANT_EDIT_NOT_ALLOWED` | 409 | none | `PUT /api/sessions/{id}/participants/{userId}` (SESSION-104) on a session that is not `SCHEDULED` or `PREPARING` (`ONGOING`, `COMPLETED`, `CANCELLED`). |
| `SESSION_TARGET_NOT_GROUP_MEMBER` | 409 | none | `PUT /api/sessions/{id}/participants/{userId}` (SESSION-104), `IN` or `OUT`, when the target is not an active member of the session's group: never a member, a former member, or a deactivated account (adding someone is a new interaction, so a deactivated account is excluded). |
| `SESSION_ALREADY_PARTICIPANT` | 409 | none | `PUT /api/sessions/{id}/participants/{userId}` with `IN` (SESSION-104) when the member is already `JOINED`, including when the member's own join or another admin call won the race for the row. |
| `SESSION_SHARE_NOT_ALLOWED` | 403 | none | `POST /api/sessions/{id}/shares` on a private standalone session (SESSION-69: a shared friend could not open it). A group session is shareable by its members since SESSION-GROUP-3 (a non-member gets `SESSION_GROUP_MEMBER_REQUIRED`). Any caller may share a public standalone session, in any status; `SESSION_NOT_FOUND` (404) comes first (SESSION-66; corrected by CLIENT-SESSION-49: it first also refused a caller who was not a `JOINED` participant, and `SESSION_NOT_SHAREABLE` (409) refused a session that was not `PREPARING` or `SCHEDULED`; both rules and that code are gone). |
| `SESSION_SPORT_REQUIRED` | 400 | none | Creating a standalone session without `sportId`, or a group session in a group that has no sport and with no `sportId` sent (SESSION-GROUP-1: a group's own sport is always used when it has one). |
| `SESSION_TITLE_REQUIRED` | 400 | none | Creating a session without a title, or updating one to a blank title (SESSION-49). |
| `SESSION_AUDIENCE_REQUIRED` | 400 | none | Creating a group session with `audience = SPECIFIC` and nobody to notify: `audienceUserIds` missing, empty, or only the creator (SESSION-GROUP-1). |
| `SESSION_AUDIENCE_NOT_MEMBER` | 400 | `{count}` | Creating a group session with `audience = SPECIFIC` and one or more `audienceUserIds` who are not members of the group; nothing is written (SESSION-GROUP-1). |
| `SESSION_RECURRENCE_DAY_INVALID` | 400 | `{mode}` | Creating or replacing a group session recurrence configuration whose `dayKey` is missing or outside the group's mode: 1 to 7 (Monday first) for `WEEKLY`, 1 to 31 for `MONTHLY` (SESSION-GROUP-4). |
| `SESSION_RECURRENCE_START_REQUIRED` | 400 | none | A recurrence configuration without `startTime` (SESSION-GROUP-4). A missing location, duration or fixed-fee amount is not an error: it saves the configuration as a draft. |
| `SESSION_RECURRENCE_DAY_LIMIT` | 409 | `{limit}` (5) | Adding, or moving, a recurrence configuration onto a day that already holds 5 in the group's mode (drafts count) (SESSION-GROUP-4). |
| `SESSION_RECURRENCE_NOT_FOUND` | 404 | none | Replacing or deleting a recurrence configuration that does not exist or belongs to another group (SESSION-GROUP-4). The group itself missing or inactive is `GROUP_NOT_FOUND` (404) first. |
| `SESSION_LOCATION_SPORT_MISMATCH` | 400 | none | Create or update with a `locationId` whose sport differs from the session's. |
| `SESSION_FEE_AMOUNT_REQUIRED` | 400 | none | `feeType` FIXED without `feeAmountVnd`. |
| `SESSION_GENDER_SLOTS_EXCEED_OPEN` | 400 | `{requested, open}` | `maleSlots + femaleSlots` is more than the open seats (`capacity - initialSlot`), checked on the resulting values at create and update (SESSION-46). |
| `SESSION_NOT_READY` | 400 | `{missing}` | `POST /api/sessions/{id}/schedule` on a `PREPARING` session that still lacks `location`, `fee` (no fee type, or `FIXED` without an amount) or `duration`; `missing` lists the names (SESSION-46). |
| `SESSION_REMINDER_TIME_INVALID` | 400 | `{timeMode}` | `POST /api/session-reminders` whose range does not fit its mode: `WINDOW` needs `fromAt` before `toAt` and at most 25 hours, `BEFORE` only `toAt` (at most 90 days ahead), `AFTER` only `fromAt` (SESSION-110). |
| `SESSION_REMINDER_DATE_PAST` | 400 | none | `POST /api/session-reminders` whose range has already ended (SESSION-110). |
| `SESSION_REMINDER_NO_SPORT_PROFILE` | 400 | none | `POST /api/session-reminders` for a sport the caller holds no active profile for (SESSION-110). |
| `SESSION_REMINDER_NO_REGION` | 400 | none | `POST /api/session-reminders` with `areaType` `PROFILE_REGION` while the caller's profile has no region (SESSION-110). |
| `SESSION_REMINDER_LIMIT_REACHED` | 409 | `{max}` (10) | `POST /api/session-reminders` when the caller already has 10 active reminders (range not yet ended); soft, two creates at once can reach 11 (SESSION-110). |
| `SESSION_REMINDER_NOT_FOUND` | 404 | none | `DELETE /api/session-reminders/{id}` for an unknown id or another player's reminder (SESSION-110). A venue of another sport on create is the existing `SESSION_LOCATION_SPORT_MISMATCH`. |

A `gameMood` that is missing on create or outside 1-10 is the generic `VALIDATION_FAILED` with `errorParams.fields.gameMood` (SESSION-46, bean validation), not a session code.
| `SESSION_RECORD_NOT_ALLOWED` | 403 | none | SESSION-50: reading, adding, changing or deleting a session's result records without access (group session: not a group member; standalone: not a `JOINED` participant, including `REQUESTED` and `INVITED`). `SESSION_NOT_FOUND` (404) comes first when the session or its group is gone. |
| `SESSION_RECORD_NOT_LOGGABLE` | 409 | none | `POST /api/sessions/{id}/records/changes` on a session that is not `SCHEDULED`, `ONGOING` or `COMPLETED` (SESSION-72 added `SCHEDULED`: a game can be set up before the start), or whose sport has no result schema (or is inactive); also the propose and confirm calls below. |
| `SESSION_RECORD_WINDOW_CLOSED` | 409 | none | The same call more than 24 hours after `scheduledEndAt` (adds, updates and deletes alike; no admin override). |
| `SESSION_RECORD_INVALID` | 400 | none | The change set breaks a rule: over 50 operations, an add without its own `clientRef`, an update or delete without an id (or a repeated one), `playerIds` empty, repeated or over 50, `data` missing or nested over 10 levels. The only code that refuses the whole request (400); every record-level code below comes back as one `REJECTED` result instead. A record with `playerIds` empty or repeated, or `data` missing or too deep, is also reported as `REJECTED` with this code. |
| `SESSION_RECORD_PLAYER_NOT_JOINED` | 400 | none | One result in a 200 response (`status: REJECTED`, `errorCode`): a player of that record is not a `JOINED` participant (a **standalone** session since SESSION-94). The other records of the change set are stored. Also the 409 of a ranking request there. |
| `SESSION_RECORD_PLAYER_NOT_MEMBER` | 400 / `REJECTED`, 409 | none | SESSION-94, a **group** session: a player of the record neither joined it nor is a group member with an active account. A `REJECTED` result of a change set, or the 409 of a ranking request. |
| `SESSION_RECORD_LIMIT_REACHED` | 400 | `{maxRecords}` | One result per refused add (`status: REJECTED`): the session already holds its sport's `maxRecords` (default 100, ceiling 500), counting stored records. The adds that still fit are stored, in request order. A burst of simultaneous adds can overshoot slightly. |
| `SESSION_RECORD_TOO_LARGE` | 400 / 413 | `{maxBytes}` | A record's `data` is over 4096 bytes (the same fixed cap as sport profile and session attributes): that record comes back `REJECTED` and the rest are stored. A request body over 64 KB is refused before parsing: 413. |
| `SESSION_RECORD_NOT_FOUND` | 404 | none | `POST /api/sessions/{id}/records/{recordId}/ranking-request` or `/verify` for a record id that does not exist or belongs to another session (SESSION-72). |
| `SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED` | 403 / `REJECTED` | none | SESSION-88: **preparing** a ranked game (an add with `isRanked = true`) without being a `JOINED` participant of the session, a `REJECTED` result of the change set (a group member who never joined can read and log normal games but not prepare a ranked one). `SESSION_RECORD_NOT_ALLOWED` comes first for a caller with no access at all (SESSION-72). SESSION-94: also the 403 of a ranking request by a named player who has not joined. |
| `SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER` | 403 | none | `POST .../records/{recordId}/ranking-request` by someone who is not a player named in the stored game (SESSION-88: only a named player proposes a normal game). |
| `SESSION_RECORD_RANKING_ALREADY_REQUESTED` | 409 | none | Proposing a game that is not `NORMAL` (already `PREPARED`, `PROPOSED` or `VERIFIED`) (SESSION-88). |
| `SESSION_RECORD_RANKING_PLAYERS_CHANGED` | 409 | none | The submitted game of a proposal names other players, or the same players on other sides, than the stored game (SESSION-88; a score is free to differ, the players are read-only). |
| `SESSION_RECORD_NORMAL_NOT_ALLOWED` | `REJECTED` | none | A change-set operation that logs a **normal** game in a `SCHEDULED` session (an add without `isRanked`, the update of a normal game, or the restore of a deleted one): only a prepared ranked game can be logged before the start (SESSION-88). |
| `SESSION_RECORD_RANKED_PLAYERS_ONLY` | `REJECTED` | none | A change-set update or delete of a ranked game (`PREPARED`, `PROPOSED`, `VERIFIED`) by someone who is not a player named in it (SESSION-88). |
| `SESSION_GROUP_STATISTICS_NOT_AVAILABLE` | 409 | none | `PUT /api/sessions/group/{groupId}/settings` that sends `statisticsEnabled` (on or off) while the group's sport does not have statistics switched on, or the group has no sport (SESSION-78); nothing is saved. The settings answer carries `statisticsEnabled: null` in that case and the client does not show the setting, so a user does not normally meet it. |
| `SESSION_GROUP_STATS_CONFIG_INVALID` | 400 | `reason`, `detail` | The `statsConfig` of `PUT /api/sessions/group/{groupId}/settings` (SESSION-83, reshaped by SESSION-84: `{columns, config}`) is not valid: `NOT_AN_OBJECT`, `KEY_UNKNOWN` (only `columns` and `config`; `detail` the key), `COLUMNS_INVALID` (not a non-empty list of unique stats), `STAT_UNKNOWN` (not a stat of the sport's catalog, in `columns` or `config`), `STAT_DISABLED_BY_SPORT` (`detail` the stat: the sport set `enabled: false` for it or for an operand of the formula), `STAT_NOT_CONFIGURABLE` (a stat of `config` other than `sessions`), `WHEN_INVALID`, `COMBINE_INVALID`. Nothing is written. |
| `SESSION_SEASON_NOT_FOUND` | 404 | none | A season that does not exist, is not this group's, or whose group is no longer active (SESSION-55). |
| `SESSION_SEASON_DATES_INVALID` | 400 | none | Create or edit with a missing date or an end before the start. |
| `SESSION_SEASON_START_IN_PAST` | 400 | `today` | A start date before today in the group's timezone. |
| `SESSION_SEASON_TOO_LONG` | 400 | `maxDays` | A season longer than 31 days (both ends counted). |
| `SESSION_SEASON_NAME_REQUIRED` | 400 | none | An edit that blanks the name (a blank name on create is `VALIDATION_FAILED`). |
| `SESSION_SEASON_TIMEZONE_MISSING` | 409 | `timezone` (when invalid) | The group's region and country have no (valid) timezone, so the dates a season is created or edited with cannot be turned into instants; none is guessed. |
| `SESSION_SEASON_LIMIT` | 409 | `max` | Create when the group already has 2 seasons `SCHEDULED` or `ONGOING`. |
| `SESSION_SEASON_OVERLAP` | 409 | `seasonId`, `startDate`, `endDate` | Create or edit sharing a day with another season of the group that is not cancelled (the end day is occupied). |
| `SESSION_SEASON_NOT_EDITABLE` | 409 | `status` | Edit of a season that is not `SCHEDULED`. |
| `SESSION_SEASON_NOT_CANCELLABLE` | 409 | `status` | Cancel of a season that is not `SCHEDULED` or `ONGOING`. |
| `SESSION_SEASON_NOT_FINALISABLE` | 409 | `status` | Finalising a season that is not `COMPLETED` (including one the status job finalised a moment ago).
| `SESSION_SEASON_LINKS_NOT_ALLOWED` | 409 | `status`, `collectionMode` | Linking or unlinking sessions of a season (either mode, SESSION-91) that is `FINALISED` or `CANCELLED` (SESSION-92: a `SCHEDULED` season takes link edits too). |
| `SESSION_SEASON_SESSION_INVALID` | 400 | `reason` (`NOT_FOUND`, `NOT_IN_GROUP`, `OUT_OF_RANGE`, `CANCELLED`, `NOT_SCHEDULED`, `TOO_MANY`), `sessionId` or `max` | A session to add (SESSION-91: or, on an AUTO season, to unlink) that does not exist, is not this group's, **ends** outside the season's window (`OUT_OF_RANGE`: the end time, or the start for a session with no end), is `CANCELLED`, is a `PREPARING` draft (`NOT_SCHEDULED`), or more than 20 ids in a list. |
| `SESSION_GROUP_STAT_IN_USE` | 409 | `detail`, `kind` | The same call drops a stat from the group's own list (a stat the old list held and the new one does not) while the group's own ranking rule names it in its sort list or its preconditions (`detail` the stat, `kind` the rule's board kind); change or delete the rule first (SESSION-83, SESSION-84). |
| `SESSION_RANKING_SORT_INVALID` | 400 | `reason`, `detail` | The sort list of a ranking rule (ADMIN `PUT /api/admin/sessions/ranking/rules/{sportId}`, SESSION-54) is not valid: `NOT_A_LIST`, `EMPTY`, `TOO_MANY_KEYS` (more than four), `KEY_UNKNOWN`, `KEY_DUPLICATE`, `DIR_INVALID`, `SUM_INVALID` (a weighted sum with no term, a term of weight 0, an unknown stat), or `STAT_NOT_COLLECTED` (`detail` is the stat the sport does not collect), or `STAT_NOT_FOR_KIND` (SESSION-82: `detail` is a single-player stat such as `sessions` named in a rule for a `PARTNER` board). Admin API only: no client screen shows it. |
| `SESSION_RANKING_KIND_INVALID` | 400 | `reason` | The board kind of a ranking rule is not available (SESSION-54): `UNKNOWN`, `TEAM_NOT_AVAILABLE` (a team has no identity yet), `SPORT_NOT_GROUPED_BY_PARTNER` (a `PARTNER` rule for a sport whose `record.scoreboard.groupBy` is not `PARTNER`). Admin API only. |
| `SESSION_RANKING_SCOPE_INVALID` | 400 | `scopeType` | A ranking rule is for a `SPORT` or a `COUNTRY` (with the country id) (SESSION-54). Admin API only. |
| `SESSION_RANKING_REQUIRE_INVALID` | 400 | `reason`, `detail` | The preconditions of a ranking rule (`require`, SESSION-54) are not valid: `NOT_A_LIST`, `TOO_MANY_CONDITIONS` (more than six), `KEY_UNKNOWN`, `OP_INVALID` (not one of `>=`, `>`, `<=`, `<`, `=`), `VALUE_INVALID` (not a finite number), or `STAT_NOT_COLLECTED` (`detail` is the stat the sport does not collect), or `STAT_NOT_FOR_KIND` (SESSION-82: `detail` is a single-player stat such as `sessions` named in a rule for a `PARTNER` board). Admin API only. |
| `SESSION_RANKING_STATISTICS_NOT_CONFIGURED` | 409 | none | A ranking rule or a rebuild for a sport whose result schema collects no statistics (no usable `record.scoreboard.columns`), so there is nothing to rank (SESSION-54). Admin API only. |
| `SESSION_RANKING_RULE_NOT_FOUND` | 404 | none | `DELETE /api/admin/sessions/ranking/rules/{sportId}` for a rule that does not exist (SESSION-54). Admin API only. |
| `SESSION_RANKING_COOLDOWN` | 429 | `retryAfterSeconds` | `POST /api/sessions/group/{groupId}/leaderboard/refresh` (SESSION-54 slice B) for a board that was built less than the cooldown ago (`app.stats.ranking.refresh-cooldown-minutes`, 60; the nightly build counts). The client shows a countdown from `retryAfterSeconds`. |
| `SESSION_RANKING_IN_PROGRESS` | 409 | none | The same refresh while the board is being built right now (the nightly run, or another refresh). Try again shortly. |
| `SESSION_GROUP_STATISTICS_OFF` | 409 | none | The same refresh for a group whose statistics switch is off (the board is not built for such a group). Distinct from `SESSION_GROUP_STATISTICS_NOT_AVAILABLE`, which is the sport's switch at the moment a group's switch is saved. |
| `SESSION_GROUP_RESET_DATE_INVALID` | 400 | `reason` (`FUTURE`, `BEFORE_GROUP_CREATED`), `date` | `PUT /api/sessions/group/{groupId}/stats-reset` (SESSION-105) with a date after today in the group's timezone, or before the day the group was created. Pick a date from the group's creation day to today. |
| `SESSION_GROUP_RESET_IN_PROGRESS` | 409 | none | A second reset request, a re-pick, or the manual board refresh (`POST .../leaderboard/refresh`) while the group's leaderboard reset is being recounted (SESSION-105). Try again when the group's `resetState` is `READY`. |
| `SESSION_RECORD_RANKING_NOT_AVAILABLE` | 409 | none | Propose or confirm for a sport whose result schema has no score slot or a record type with no reader (SESSION-72). |
| `SESSION_RECORD_RANKING_NOT_RANKABLE` | 409 | `{reason}` | Propose: a game whose sides have a different number of players (`TEAM_SIZES_DIFFER`, scored or not), a scored game with equal scores in a sport that allows no draws (`SCORES_EQUAL`), or an invalid one (its reason); a game the second team won can be proposed, the higher score wins (SESSION-80, which replaced `FIRST_TEAM_NOT_AHEAD`). SESSION-88: **preparing** a ranked game or **updating** one into sides of different size is refused with `TEAM_SIZES_DIFFER` (a `REJECTED` result of the change set); **propose** returns it too (the submitted game must be rankable, with `NO_SCORE` for a game without a score); **confirm** no longer needs a score. `reason` is a stable upper-case token (SESSION-72). |
| `SESSION_RECORD_VERIFY_NOT_A_PLAYER` | 403 | none | Confirming a ranking game by someone who is not named in the record (SESSION-72). |
| `SESSION_RECORD_NOT_PROPOSED` | 409 | none | Confirming a record that is `NORMAL`, i.e. never prepared or proposed as a ranking game (SESSION-72; SESSION-88 names the status). |

Deliberately **not coded** (user decision, SESSION-45): the technical validation 400s — session attributes too large or unserializable, an invalid `viewerZoneId`, and the 11 `SessionController` query-parameter checks on upcoming/history/discover/counts. They keep their English `message`, the client shows the generic copy, and each throw site logs a `warn` with the offending value. The group-session settings and recurrence endpoints (SESSION-GROUP-4) reuse `GROUP_NOT_FOUND` (404, a missing or inactive group, before any permission answer), `SESSION_GROUP_MEMBER_REQUIRED` and `SESSION_GROUP_ADMIN_REQUIRED` (403), `SESSION_SPORT_REQUIRED` (a group with no sport), `GROUP_RECURRENCE_LOCATION_SPORT_MISMATCH` (400) and the two audience codes. A sport or location missing on create/update surfaces the `SPORT_NOT_FOUND` code (§ sport) or the location module's own error (LOC-6). A deactivated caller gets no special answer from any session endpoint (U12 known gap, no check added). A deleted group makes join/modify/cancel/approve answer a 403 group code rather than `SESSION_NOT_FOUND`, because the group membership check fails first.

#### reference (REF-5, `ReferenceServiceImpl`, `ReferenceController`)

The module's four endpoints are public reads (plus `POST /resolve`); only the geo-selection checks that user flows run through `ReferenceService.requireValidSelection` and the regions list can fail in a way a user can act on. No status moved: the 400s stay 400, the 404 stays 404. Language errors are `LANGUAGE_UNKNOWN` (§ user, coded by U21), not repeated here.

| Code | Status | Params | When |
|---|---|---|---|
| `COUNTRY_NOT_FOUND` | 404 | none | `GET /api/reference/countries/{id}/regions` for an unknown or inactive country. |
| `COUNTRY_UNKNOWN` | 400 | `{country}` | A country/region selection (register, profile update) naming an unknown or inactive country. |
| `REGION_UNKNOWN` | 400 | `{region, country}` | The selected region is unknown, inactive, or not in the selected country (one code: a client cannot act differently on the three causes; a region deactivated by a data refresh such as REF-3 lands here). |
| `REGION_COUNTRY_REQUIRED` | 400 | none | A region sent without any country. |

Deliberately **not coded**: the `POST /api/reference/resolve` request validation (more than 10 locales, a locale over 35 characters, a `timeZoneId` over 64, a coordinate out of range, only one of latitude/longitude) stays the generic `VALIDATION_FAILED` with per-field `errorParams`, because the browser pre-fill ignores a failed resolve; and the `GeoBoundaryResolver` `IllegalStateException`s, which happen at startup on bundled data and are not user-reachable. All four endpoints are public and run no `isActive` check; the selection check runs inside register and profile update, where a deactivated caller behaves as the U12 known gap describes (no check added here).

#### location (LOC-6, `LocationServiceImpl`, `GoogleMapsUrlResolver`, `LocationController`)

Six user-reachable errors are coded. The two favorite stale-state errors moved from 400 to 409 (the A25 precedent for "already in the target state"); the client treats them as a double-click or second-tab case, refetches and shows no error (CLIENT-ERR-8; the cross-module review is part of CLIENT-ERR-9). A create against an unknown or deactivated sport reuses `SPORT_NOT_FOUND`. No `*_NOT_FOUND` response message carries the id any more (LOC-6 also stripped it from `SPORT_NOT_FOUND` and `COUNTRY_NOT_FOUND`); the id is logged server side.

| Code | Status | Params | When |
|---|---|---|---|
| `LOCATION_NOT_FOUND` | 404 | none | `GET /api/locations/{id}` or `POST /api/locations/{id}/favorite` for a missing location. Also raised through `LocationService.getLocation` for session create/update and a group recurrence location, so those flows can return it. |
| `LOCATION_SPORT_PROFILE_REQUIRED` | 400 | none | Favoriting a location whose sport the caller holds no active profile for. |
| `LOCATION_ALREADY_FAVORITED` | 409 | none | Favoriting a location the caller already favorited (moved from 400 by LOC-6). |
| `LOCATION_NOT_FAVORITED` | 409 | none | Unfavoriting a location the caller has not favorited (moved from 400 by LOC-6). |
| `LOCATION_MAPS_URL_INVALID` | 400 | none | `POST /api/locations/resolve-maps-url` with text that is not a URL with a host. |
| `LOCATION_MAPS_URL_UNSUPPORTED` | 400 | none | `POST /api/locations/resolve-maps-url` with a host that is not a Google Maps host. |

Deliberately **not coded**: the `sportId is required` checks (search, favorites; the controller's required `sportId` request parameter already rejects a missing one before the service runs), the service-level `url is required` guard, and the `@Valid` field messages (stay `VALIDATION_FAILED`). Timezone derivation is best-effort and never throws, so it has no error surface.

#### notification (NTF-5, `NotificationServiceImpl`, `NotificationGate`, `NotificationController`)

The user-reachable errors are `PUT /api/notifications/{id}/read`, raised by the coded `ResourceGate.require` overload (the same shape as `SESSION_*` and `POST_*`). No status moved. The id is not in the message; it is logged server side (a 404 is not logged by `GlobalExceptionHandler`, and a 403 here means a crafted id, since the list only returns the caller's own rows), and, from NTF-10, the two `PUSH_*` codes of the web push subscription endpoints (below).

| Code | Status | Params | When |
|---|---|---|---|
| `NOTIFICATION_NOT_FOUND` | 404 | none | Marking read a notification id that does not exist. |
| `NOTIFICATION_FORBIDDEN` | 403 | none | Marking read a notification that belongs to another user. |
| `PUSH_NOT_CONFIGURED` | 503 | none | NTF-10: `GET /api/notifications/push/public-key` or `PUT /api/notifications/push-subscriptions` while web push is off on this server (the VAPID settings are not set). The client hides the notification opt-in. |
| `PUSH_ENDPOINT_NOT_ALLOWED` | 400 | none | NTF-10: `PUT /api/notifications/push-subscriptions` with an endpoint that is not an `https` URL on an allowed push service host (`app.push.allowed-endpoint-hosts`). The client shows its own en/vi text (CLIENT-PWA-2). |

#### media (MEDIA-1, `MediaUploadService`, `MediaServiceImpl`, `MediaController`)

| Code | Status | Params | When |
|---|---|---|---|
| `MEDIA_TYPE_NOT_ALLOWED` | 400 | `allowed` | `POST /api/media/upload-url` with a content type other than JPEG, PNG or WebP. |
| `MEDIA_TOO_LARGE` | 400 | `maxBytes` | `POST /api/media/upload-url` with a size over the limit (5 MB), or a confirm whose uploaded object is over it. |
| `MEDIA_NOT_FOUND` | 404 | none | Confirm or claim of a media id that does not exist, belongs to someone else, or is of another purpose (one answer for all three, so ids cannot be probed). |
| `MEDIA_NOT_UPLOADED` | 400 | none | Confirm before the file reached the store (the PUT did not happen or failed). The client uploads again with the same URL while it is valid. |
| `MEDIA_INVALID_IMAGE` | 400 | `reason` (`FORMAT`, `UNREADABLE`, `DIMENSIONS`) | Confirm of bytes that are not a readable JPEG, PNG or WebP, or are over 4000 px a side or 12 megapixels. The row stays `PENDING`; the client asks for a new upload URL. |
| `MEDIA_EXPIRED` | 409 | none | The caller's own upload is gone (evicted by newer uploads, expired by the sweep, or released). The client uploads the file again by itself; this is not a failure the user should see. |
| `MEDIA_NOT_READY` | 400 | none | Claim of the caller's own upload that was never confirmed. |
| `MEDIA_ALREADY_USED` | 409 | none | Claim of a picture that is already attached to something. |
| `MEDIA_BUSY` | 503 | none | Confirm when every decode slot (2) is taken; retry in a moment. |
| `MEDIA_STORAGE_UNAVAILABLE` | 503 | none | The object store did not answer or refused; retry. |
| `MEDIA_RAW_URL_NOT_ALLOWED` | 400 | none | `PUT /api/users/{id}/profile` (U30), and (B35) `POST /api/groups`, `PUT /api/groups/{id}` and `PUT /api/groups/{id}/generalData`, with an `avatarUrl` or `coverUrl` that is not the stored value: a picture is set by uploading it and sending its `mediaId`, never a URL. Echoing the stored URL is accepted (for a group whose picture is an upload the stored URL string is empty, so only an empty value echoes; a group picture is changed through `PUT /api/groups/{id}/avatar` and `.../cover`). |
| `MEDIA_CHANGE_CONFLICT` | 400 | none | `PUT /api/users/{id}/profile` (U30) with an `avatarMediaId` and `removeAvatar: true` (or the cover pair) together. A defensive code: the client sends one or the other. |

#### feedback (FEEDBACK-1, `FeedbackServiceImpl`, `FeedbackController`)

| Code | Status | Params | When |
|---|---|---|---|
| `FEEDBACK_MESSAGE_REQUIRED` | 400 | none | `POST /api/feedback` with a message that is missing, empty or only whitespace after trimming. |
| `FEEDBACK_MESSAGE_TOO_LONG` | 400 | `max` (2000) | `POST /api/feedback` with a message over 2000 characters after trimming. |
| `FEEDBACK_RATE_LIMITED` | 429 | `seconds` | `POST /api/feedback` when the caller already sent 5 messages in the last rolling hour; `seconds` is the wait until one frees. |

Deliberately **not coded**: `GET /api/notifications` and `GET /api/notifications/unread-count` (scoped to the caller, no error path; an empty result is a 200); the STOMP `CONNECT` rejection (`StompAuthenticationException`, a WebSocket frame error outside the `ApiResponse` contract; the client reconnects after a token refresh); and the RabbitMQ consumers (no user surface). A deactivated caller gets the same answers as anyone else on REST and STOMP (U12 known gap, no check added).

That completes the Phase B audits: every module's section is above.
