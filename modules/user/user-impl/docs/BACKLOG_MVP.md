# User Module — Feature Backlog

**Version:** MVP v1  
**Module:** `modules/user/user-impl`  
**Last updated:** 2026-12-28 (U37 done)

---

## How to use this file

- Pick the first `TODO` ticket in the implementation order
- Mark it `IN PROGRESS` at the start of the session
- Mark it `DONE` when implementation + tests are complete
- Use `/workon user MVP` to resume

---

## Open (TODO / IN PROGRESS)

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | [U19](MVP/U19_REMOVE_CITY_FIELD.md) | Remove `city` field entirely from the backend — superseded by Region (U16), found during CLIENT-REF-3 pickup | `TODO` |
| 2 | [U28](MVP/U28_FINISH_THE_DEACTIVATED_ACCOUNT_INTERACTION_AUDIT.md) | Finish the audit of "new interaction" paths against the deactivated-account rule (session approve/reject, group accept/approve, `acceptFriendRequest`, notification fan-out, tags, every other user-id input); file a ticket in the owning module for each gap (NEXT_TOPICS) | `TODO` |
| 3 | [U29](MVP/U29_FRIEND_SEARCH_FOR_THE_SHARE_DIALOG.md) | Search the caller's friends by name: optional `q` and `size` on `GET /api/users/friends` (the app's name rule, active friends, plain call unchanged), for the Share dialog; client ticket CLIENT-SESSION-53 | `TODO` |
| 4 | [U31](MVP/U31_COPY_THE_GOOGLE_PICTURE_INTO_OUR_OWN_STORAGE.md) | Copy the hotlinked Google picture (A36) into our own storage through the media module; low priority follow-up of A36; depends on MEDIA-1 and U30 | `TODO` |

---

## Done

| # | Ticket | Title | Status |
|---|---|---|---|
| 0 | [U37](MVP/U37_FIRST_NAME_ONLY_DISPLAY_NAME.md) | Done 2026-12-28: a person with a first name and no last name shows that first name (not their email) everywhere a name is shown: one rule `DisplayName.ofNames` for `User`, `UserResponse` and the summaries, and `displayNameOf` replacing 14 client template strings; no endpoint, DTO or column change. | `DONE` |
| 1 | [U36](MVP/U36_RELATIONSHIP_LOOKUP_FOR_ANOTHER_USER.md) | Done 2026-12-21: `GET /api/users/{userId}/relationship` returns the caller's friendship status with a user (`NONE`, `PENDING_SENT`, `PENDING_RECEIVED`, `FRIENDS`) plus the pending `requestId`, for the client user info card (FRIEND-4); point lookups (at most 3 queries), self and a deactivated target are `NONE`, an unknown target 404; 9 new Spock cases, `UserRelationshipIntegrationTest` (10), 6 mutations killed | `DONE` (2026-12-21) |
| 2 | [U35](MVP/U35_CLEAR_THE_COUNTRY_ON_PROFILE_UPDATE.md) | Done 2026-12-16: `PUT /api/users/{id}/profile` takes `clearCountry: true` to clear the country, region and location (with a country, region or location it is `400 COUNTRY_CHANGE_CONFLICT`); the client sends it when the country is emptied; readers of a null country census-checked. | `DONE` |
| 3 | [U34](MVP/U34_REFUSE_A_PHONE_THAT_DOES_NOT_PARSE_ON_PROFILE_UPDATE.md) | Done 2026-12-16: `PUT /api/users/{id}/profile` refuses a changed unparseable phone with `400 INVALID_PHONE_NUMBER` (nothing saved); a stored legacy `INVALID` phone re-sent unchanged still passes; no backfill; pairs with auth A41. | `DONE` |
| 4 | [U33](MVP/U33_TRIM_NAME_USERNAME_AND_PHONE_ON_PROFILE_UPDATE.md) | Done 2026-12-16: `PUT /api/users/{id}/profile` stores the trimmed first name, last name and username (a username under 3 characters once trimmed is the same `400 VALIDATION_FAILED` as the length rule); the phone was already trimmed; no backfill of old rows; Keycloak-side trimming left to A41. | `DONE` |
| 5 | [U32](MVP/U32_REJECT_AN_EMPTY_FIRST_NAME_ON_PROFILE_UPDATE.md) | Done 2026-12-16: `PUT /api/users/{id}/profile` refuses a `firstName` that is sent but blank (empty or only spaces) with `400 FIRST_NAME_REQUIRED` and saves nothing; an absent one still means unchanged, an account with an empty stored first name can still save its other fields; client text and the form check are ACCOUNT-8. | `DONE` |
| 6 | [U30](MVP/U30_USER_AVATAR_AND_COVER_FROM_AN_UPLOADED_MEDIA_ID.md) | Done 2026-12-15: a user's avatar and cover come from an uploaded `mediaId` (`avatarMediaId` / `coverMediaId` on `UpdateProfileRequest`; `removeAvatar` / `removeCover` to clear; `V132` two nullable columns): the picture is claimed as `USER_AVATAR` / `USER_COVER`, the previous one released in the same transaction, the public CDN URL stored in `avatar_url` / `cover_url` (every reader and the chat sync unchanged); a raw URL is accepted only when it equals the stored one (`400 MEDIA_RAW_URL_NOT_ALLOWED`), a media id with its remove flag is `400 MEDIA_CHANGE_CONFLICT`; a request that changes a picture takes the user row lock (two saves cannot leak an attached picture); Spock 13 + 10 IT cases (MinIO) + 2 real-PostgreSQL race tests; the form is CLIENT-MEDIA-1 | `DONE` |
| 7 | [U27](MVP/U27_DROP_ROLES_AND_USER_ROLES_TABLES.md) | Done 2026-11-09: the `roles` and `user_roles` tables (`V084`), the `Role` entity, `RoleRepository`, `User.roles` and `UserService.getUserRoles` are gone; roles are Keycloak's (A37). Shipped in the same server release as A37, so the previous release cannot be redeployed on that database (rollback = the pre-deploy dump named in the release notes) | `DONE` |
| 8 | [U26](MVP/U26_CHANGE_EMAIL.md) | Done 2026-10-21: change the caller's email in two steps, both proofs needed: the caller (current password, or a `CHANGE_EMAIL` code mailed to the current address) and the new mailbox (`POST /api/users/me/email-change-code` mails a code bound to that exact address to it; 60 s lock, 10 a day); `PUT /api/users/me/email` then moves Keycloak and the copy to the new address, verified, with the A35 key recomputed and the username moved when it was the old email, removes the Google link and a Google avatar, drops pending codes; duplicates by the A35 rule (table and Keycloak); needs the realm's `editUsernameAllowed` (`apply-realm-edit-username.sh`); Spock + 29 IT cases, `verify-email-change.mjs` live; the UI is client ACCOUNT-7 | `DONE` |
| 9 | [U24](MVP/U24_SELF_DEACTIVATION_AND_PASSWORD_CHANGE_FOR_KEYCLOAK_USERS.md) | Done 2026-10-19: the local password is dropped (`V083`, `users.password_hash`); deactivation and password change confirm with exactly one of the current password (the backend asks Keycloak through the new backend-only client `sportconnect-credentials`, password grant, tokens discarded, wrong-password limit before Keycloak is asked) or a 6-digit code emailed for 15 minutes (60 s resend, 5 tries, bound to its purpose); the new password is set through the Keycloak admin API (service account, `manage-users`); `POST /api/users/me/confirmation-code`, 8 new error codes, `TooManyRequestsException` (429); Spock + 22 IT cases, `:server:test` 639, `verify-credentials-client.mjs` pass on dev and on a fresh import, `keycloak-e2e` 11/11; the UI is client ACCOUNT-6 | `DONE` |
| 10 | [U23](MVP/U23_USERS_SCHEMA_NULLABLE_EMAIL_UNIQUE_PHONE.md) | `users` schema for the Keycloak move: nullable email, unique E.164 phone, email-or-phone check, null-safe email consumers, `PHONE_ALREADY_USED`; gates auth A25/A26 and unblocks A22 | `DONE` |
| 11 | [U22](MVP/U22_SELF_SERVICE_ACCOUNT_DEACTIVATION.md) | Self-service account deactivation (2026-10-13) — `POST /api/users/me/deactivate` with `{ currentPassword }`: re-confirms the password (`400 CURRENT_PASSWORD_INCORRECT`), soft-deletes the caller and revokes every session exactly like the admin path (U12); a deactivated caller is `404`; the account can come back through A9; `SelfDeactivationIntegrationTest` (6); client ACCOUNT-4 | `DONE` |
| 12 | [U21](MVP/U21_ERROR_CODE_AUDIT.md) | **[Error handling · Phase B]** Error code audit for the user module — 17 sites coded (`USER_PROFILE_NOT_OWNED`, `HEIGHT/WEIGHT/SHOE_SIZE_OUT_OF_RANGE` with `{min,max}`, `GENDER_INVALID`, `LANGUAGE_UNKNOWN`, `LOCATION_*`, `CURRENT_PASSWORD_INCORRECT`, `SEARCH_KEYWORD_TOO_SHORT`, friend codes); the four friend-state conflicts moved **400 → 409**; `USER_NOT_FOUND`/`FRIEND_REQUEST_NOT_FOUND` coded; **shoe size is now millimetres** (`shoeSizeCm` → `shoeSizeMm`, V077 renames the column and multiplies by 10, client renamed in the same change). Spock 185 + new `UserErrorCodesIntegrationTest` (21); `:server:test` 401/401; V077 verified on real Postgres. Pairs with CLIENT-ERR-3 | `DONE` (2026-10-05) |
| 13 | [U20](MVP/U20_GENDER_AS_VALIDATED_ENUM.md) | `gender` is now a closed set (`MALE` / `FEMALE`) — `Gender` enum in `user-api`, strict upper-case validation in `updateProfile` (`400` "gender must be one of: MALE, FEMALE"; `""` clears, `null` skips), migration `V076` normalising legacy rows (+ `CHECK` constraint); wire contract still a string. Spock + new `ProfileGenderIntegrationTest` (6); `:server:test` 367/367; migration verified on real Postgres | `DONE` (2026-10-02) |
| 14 | [U18](MVP/U18_DEDICATED_USER_SUMMARY_BATCH_LOOKUP.md) | Dedicated `getUserSummariesByIds` — a PII-free `{id, fullName, avatarUrl}` batch method migrated onto all 16 real `getUsersByIds` call sites (notification/session/group/post-impl); none read anything beyond those two fields | `DONE` |
| 15 | [U17](MVP/U17_STOP_LEAKING_EMAIL_AND_LOCATION_FROM_GET_USERS_FRIENDS.md) | Stop `GET /api/users/friends` leaking email and precise location — reuses U11's `UserInfoResponse`, found via the U16 `getUsersByIds` discussion | `DONE` |
| 16 | [U16](MVP/U16_USER_COUNTRY_REGION_LANGUAGE_LINKS.md) | Link users to Country / Region / Language (2026-09-26) — `users.country_id`/`region_id` (V075, ids only, re-runnable backfill of the legacy `country` text), profile update takes `countryId`/`regionId` (free-text `country` dropped, silently ignored), `UserResponse` + `countryId`/`regionId`/`regionName` with `country` = resolved name, optional language/country/region/coordinates at register (validated before the user is saved), validated `UserPreference.language`, deactivated caller rejected on both preference calls. New `user-impl → reference-api` edge. `getUsersByIds` deliberately does not resolve names (hot path); `searchUsers` resolves one lookup per page. Unblocks CLIENT-REF-2/3 and A24. Green: user-impl 162 + auth-impl 59 Spock, +30 IT, full `:server:test` 359, live on real Postgres | `DONE` |
| 17 | [U15](MVP/U15_ACTIVE_SPORT_IDS_ON_USER_INFO_RESPONSE.md) | `activeSportIds: List<Long>` on `UserInfoResponse` (2026-09-04) — PII-free sport-id list a non-owner read needs (friend-profile sport pills), via a new cross-domain `user-impl → sport-api` call (`getUserProfiles(id)`, active-only) in a new `UserService.toPublicUserInfo(UserResponse)`. Fills the gap A22 left removing `GET /sports/profiles/user/{id}`. Unblocks client SPORT-11. Green: `:modules:user:user-impl:test` + full `:server:test` + live smoke | `DONE` |
| 18 | [U14](MVP/U14_DEDICATED_FRIENDS_DIRECTORY_PROFILE_ENDPOINT.md) | Dedicated Friends-directory profile endpoint — resolved to **no backend change**: U11's `UserInfoResponse` already is the contract Friends needs; client cleanup handed to `FRIEND-2` | `DONE` |
| 19 | [U13](MVP/U13_NOTIFICATION_OUTBOX_WIRING_FRIEND_REQUEST_RECEIVED_ACCEPTED.md) | Notification outbox wiring — friend request received/accepted | `DONE` |
| 20 | [U12](MVP/U12_REVOKE_SESSIONS_WHEN_A_USER_IS_DEACTIVATED.md) | Revoke sessions when a user is deactivated | `DONE` |
| 21 | [U11](MVP/U11_PROTECT_USER_DATA_SCOPE_PUBLIC_USER_LOOKUP_ENDPOINTS.md) | Protect user data — scope public user-lookup endpoints away from full PII | `DONE` |
| 22 | [U8](MVP/U8_FIX_N1_PENDING_REQUESTS.md) | Fix N+1 in UserFriendServiceImpl pending-request mappers | `DONE` |
| 23 | [U2](MVP/U2_JWT_IDENTITY_AND_SOFT_DELETE_FIX.md) | JWT-based identity + soft-delete query fix | `DONE` |
| 24 | [U3](MVP/U3_USER_PREFERENCE_ENDPOINTS.md) | UserPreference endpoints | `DONE` |
| 25 | [U4](MVP/U4_PASSWORD_CHANGE_ENDPOINT.md) | Password change endpoint | `DONE` |
| 26 | [U5](MVP/U5_TEST_COVERAGE_BACKFILL.md) | Test coverage backfill | `DONE` |
| 27 | [U6](MVP/U6_USER_DISCOVERY.md) | User discovery — find people to add as friends | `DONE` |
| 28 | [U7](MVP/U7_GENERAL_PHYSICAL_PROFILE_STATS.md) | General physical profile stats | `DONE` |
| 29 | [U1](MVP/U1_FRIENDSHIP_SYSTEM.md) | Friendship system | `DONE` |
| 30 | [U9](MVP/U9_FIX_SENDFRIENDREQUEST_CRASH_ON_RE_SEND_AFTER_DECLINE.md) | Fix sendFriendRequest crash on re-send after decline/cancel/unfriend | `DONE` |
| 31 | [U10](MVP/U10_CROSSED_FRIEND_REQUESTS_ESTABLISH_FRIENDSHIP_IMMEDIATELY.md) | Crossed friend requests establish friendship immediately | `DONE` |

---

**Dependencies:**
```
U2 → U4
U3, U5, U6, U7: no hard dependency (can run in parallel with anything)
U6 reuses U1 (Friendship system, DONE) for friendship-status enrichment
U12 (DONE 2026-08-28) added a new user-impl → auth-api dependency (Fix 1) — this created a circular
  Spring bean dependency with AuthServiceImpl (which already depended on UserService), fixed via
  @Lazy on UserServiceImpl's AuthService field, same pattern as GroupServiceImpl's @Lazy PostService
U13 (DONE 2026-08-28) added a new user-impl → spring-boot-starter-amqp dependency and a
  user-impl → notification-impl event-payload contract (via user-api's new
  com.sportconnect.user.api.event package). Consumer side shipped in modules/notification in the
  same ticket; client NotificationType/getNotificationText cases deferred to a CLIENT-NOTIF-* ticket.
U14 (DONE 2026-08-29) — resolved to **no backend change**. U11 (2026-08-28) already narrowed
  `GET /api/users/{userId}` to `UserInfoResponse` (`id`/`fullName`/`username`/`avatarUrl`/
  `coverUrl`/`bio`, `hasRole('USER')`-gated), which is exactly the contract Friends needs (a
  superset — Friends renders only fullName/bio/avatar/cover). No new endpoint warranted; the
  client feature-folder cleanup stays with client FRIEND-2 (now unblocked). See U14's own doc
  § Resolution.
U15 (DONE 2026-09-04) added a new user-impl → sport-api dependency (interface + DTOs only;
  sport-api depends solely on :modules:common, so no cycle — unlike U12's auth-api edge).
  `UserInfoResponse` gained `activeSportIds`; new `UserService.toPublicUserInfo(UserResponse)`
  does the cross-domain `getUserProfiles(id)` read. Unblocks client SPORT-11 (friend-profile
  sport pills rewire onto the new field).
U16 (DONE 2026-09-26) added a new user-impl → reference-api dependency (interface + DTOs only;
  reference-api depends solely on :modules:common, so no cycle) and a user-api `UserRegistrationDetails`
  consumed by auth-impl. `users.country_id`/`region_id` are plain ids (no FK). `getUsersByIds` returns the ids
  but deliberately does NOT resolve country/region names (hot batch call) — see U16's doc. Client changes
  are CLIENT-REF-2 (sign-up) and CLIENT-REF-3 (profile), both unblocked.
U17 (DONE 2026-09-27) fixed GET /api/users/friends leaking email/location (found while discussing
  U16's getUsersByIds decision). Reused U11's UserInfoResponse; getFriends' return type changed
  List<UserResponse> -> List<UserInfoResponse> (one backend caller, updated in place; client was
  already a strict subset, compatible as-is). No schema change.
U18 (DONE 2026-09-27) added a new user-api DTO (UserSummaryResponse) and UserService method
  (getUserSummariesByIds) migrated onto all 16 real getUsersByIds call sites across
  notification-impl/session-impl/group-impl/post-impl (none read anything beyond
  fullName/avatarUrl) -- an internal refactor, no REST contract changed for any of those four
  modules. getUsersByIds itself is unchanged and kept for any future batch caller that genuinely
  needs the full UserResponse shape.
```

---

## Removed / Deferred

- **Partner/skill matching + user discovery** — discussed during the 2026-07-01 backend brainstorm;
  explicitly deferred, not scoped as a ticket. Depends on cross-domain `UserSportProfile` (lives in
  the `sport` module) + geospatial queries — warrants its own design conversation before scoping.
