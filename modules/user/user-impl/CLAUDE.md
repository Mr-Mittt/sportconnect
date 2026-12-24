# CLAUDE.md — user-impl

User entity with UUID PK and PostGIS geolocation, profile CRUD, and soft delete (roles are Keycloak's, A37).

## Dependencies

| From | Why |
|---|---|
| `modules/user/user-api` | UserService interface + all DTOs |
| `modules/common` | ApiResponse<T>, shared exceptions |
| `modules/sport/sport-api` | U15: `UserSportProfileService.getUserProfiles(id)` — the target's active sport ids for `UserInfoResponse.activeSportIds` (no cycle; `sport-api` → only `common`) |
| `modules/auth/auth-api` | U24: `KeycloakCredentialService` — confirm a current password and set a new one in Keycloak (no cycle; `auth-api` → only `common`) |
| `modules/email/email-api` | U24: `EmailSender` for the confirmation-code email (this module writes the text) |
| `modules/reference/reference-api` | U16: `ReferenceService` — `requireValidSelection`, `isActiveLanguage`, batch `getCountriesByIds` / `getRegionsByIds` (no cycle; `reference-api` → only `common`) |
| Hibernate Spatial 6.4.0 | Maps `geography(Point,4326)` to JTS `Point` |
| JTS 1.19.0 | `GeometryFactory`, `Point`, `Coordinate` |

## Key Classes

| Class | Purpose |
|---|---|
| `User` | UUID PK; PostGIS `Point` location; `isActive` soft delete; no roles: they are Keycloak's (A37) and the `roles` / `user_roles` tables and the `Role` entity are gone (U27, `V084`) |
| `UserServiceImpl` | CRUD + location conversion; `GeometryFactory(PrecisionModel(), 4326)` created in constructor |
| `UserController` | `/api/users/**` — GET lookups are `hasRole('USER')` since U11 (not public); the by-id/email/username lookups return `UserInfoResponse` (PII-free, + `activeSportIds` since U15) |

## Location Pattern

```java
// Creating a point — always longitude=X, latitude=Y
Coordinate coord = new Coordinate(request.getLongitude(), request.getLatitude());
Point point = geometryFactory.createPoint(coord);

// Reading back
double latitude  = point.getY();
double longitude = point.getX();
```

## Endpoints

```
GET    /api/users/{userId}
GET    /api/users/{userId}/relationship  ROLE_USER  (U36: the caller's friendship state with that user -> { status: NONE | PENDING_SENT | PENDING_RECEIVED | FRIENDS, requestId (only for the two pending states) }; self and a deactivated target are NONE, an unknown target 404; `UserFriendService.getRelationship`, at most 3 point queries)
GET    /api/users/email/{email}
GET    /api/users/username/{username}
GET    /api/users/check/email?email=
GET    /api/users/check/username?username=
PUT    /api/users/{userId}/profile       ROLE_USER
POST   /api/users/me/deactivate          ROLE_USER  (U22, U24: body { currentPassword | verificationCode }, exactly one; soft-deletes the caller; the A25 gate refuses them from the next request)
PUT    /api/users/me/password            ROLE_USER  (U24: { currentPassword | verificationCode, newPassword }; the new password is set in Keycloak)
POST   /api/users/me/confirmation-code   ROLE_USER  (U24: { purpose: DEACTIVATE | CHANGE_PASSWORD | CHANGE_EMAIL } -> emails a 6-digit code to the CURRENT address, { resendAfterSeconds: 60, expiresInSeconds: 900 }; NEW_EMAIL is refused here)
POST   /api/users/me/email-change-code   ROLE_USER  (U26 step 1: { newEmail } -> 409 EMAIL_ALREADY_REGISTERED / 400 NEW_EMAIL_SAME_AS_CURRENT (also a re-spelling of the own mailbox by the A35 key, `KeycloakCredentialService.isSameMailbox`), else emails a code bound to that exact address to it; 60 s lock, 10 a day)
PUT    /api/users/me/email              ROLE_USER  (U26 step 2: { newEmail, newEmailCode, currentPassword | verificationCode } -> Keycloak and the copy move to the new address, verified; Google unlinked, Google picture cleared)
POST   /api/users/me/email-verification    ROLE_USER  (A33: asks Keycloak to email its verification link -> { alreadyVerified, resendAfterSeconds: 60 }; nothing is sent and the copy is synced when Keycloak already has the email verified; 429 VERIFICATION_RESEND_TOO_SOON)
DELETE /api/users/{userId}               ROLE_ADMIN
```

## Run Tests

```bash
./gradlew :modules:user:user-impl:test
```

## Gotchas

- `leetcode.java` and `leetcodeSpec.groovy` are scratch files — not application code, ignore them.
- A37: `UserServiceImpl.provisionExternalUser()` attaches no role. Roles are Keycloak's (the realm default role USER is what every account holds) and reach the backend in the access token; the `roles`/`user_roles` tables, `Role`, `RoleRepository`, `User.roles` and `UserService.getUserRoles` were dropped by U27 (`V084`, shipped in the same server release as A37, so the previous release cannot run against that database). (`createUser` and `updateUserPassword` went with the register and reset endpoints, A28.)
- **Country / region / language (U16).** `users.country_id` / `region_id` are plain ids into the reference domain (no FK, no JPA
  relation). `users.country` (free text) is **legacy**: never written any more, kept only as the display fallback for users whose text
  matched no country row. `UserResponse.country` is the linked country's English name, else that legacy text.
  - **`getUsersByIds` deliberately does not resolve display names** — it returns `countryId`/`regionId` only (`country` = legacy text,
    `regionName` = `null`). It is the hot batch call behind feed, comments, group and session lists (Discover included), none of which
    shows a country; resolving would add up to two reference queries to each. A caller that needs names collects the ids and calls
    `ReferenceService.getCountriesByIds` / `getRegionsByIds` once. Every single-user read and `searchUsers` **do** resolve (`GeoNames`),
    with one lookup per page, never per row. `UserFriendServiceImpl.getFriends` builds its own PII-free `UserInfoResponse` (U17), not
    `UserResponse` at all.
  - **Display-name-only callers should use `getUserSummariesByIds`, not `getUsersByIds` (U18).** A census of every real cross-domain
    `getUsersByIds` call site (`notification-impl`, `session-impl`, `group-impl`, `post-impl` — 16 sites) found none reading anything
    beyond `fullName`/`avatarUrl`; all were migrated to the new method, which returns `UserSummaryResponse { id, fullName, avatarUrl }`
    (no PII, no geo fields, nothing that grows unnoticed the way `UserResponse` has). Same one-query, no-active-filter contract as
    `getUsersByIds`. Keep new batch-by-id callers on this method unless they genuinely need more of `UserResponse`.
    A caller that only needs to **drop deactivated accounts** from a list of ids uses `getActiveUserIds(Collection<UUID>)` (SESSION-66): one `SELECT u.id ... WHERE u.id IN :ids AND u.isActive = true` (`UserRepository.findActiveIdsByIdIn`), ids only, no row loaded or mapped; empty or null input does not query. It is backed by the partial index `idx_users_active_id` (`users (id) WHERE is_active = true`, V093). **Display lookups include deactivated accounts, interaction lookups exclude them** (root `CLAUDE.md` § Account lifecycle): `getUserSummariesByIds`/`getUsersByIds` to show a name, `getActiveUserIds` before reaching or acting on someone.
  - **Profile update rule:** `countryId` present → `regionId` *replaces* the region (absent = cleared, so clients send both); a lone
    `regionId` is validated against the stored country; validated with `ReferenceService.requireValidSelection` (→ `400`) **before** any
    other field is applied. An old client's free-text `country` is silently ignored by Jackson (not rejected). Clearing a country is unsupported.
  - **Preferences:** `language` must be an active reference language code (`400`); both `getPreferences` and `updatePreferences` reject a
    deactivated caller with `404` before any row is created (the read auto-creates one, and the JWT filter does not recheck `isActive` — U12).
  - **`V075` backfill** links `users.country` text to a country by name / iso2 / iso3, case- and space-insensitive, only where
    `country_id IS NULL` — so it is safe to re-run, and **REF-4 must re-run it** once more countries are seeded. `users.region_id` is not backfilled.
- `UserPreference` entity and table (V001): `UserPreferenceServiceImpl` serves `GET`/`PUT /api/users/me/preferences`; the row is created lazily
  on first access, or at register when a language is given. `language` is `VARCHAR(35)` (matches `languages.code`) since V075.
- Always use `findByIdAndIsActiveTrue()` in new queries — `findById()` returns soft-deleted users too.
- **One name-search rule for the whole app (SESSION-GL-64).** Every search of people by name goes through `UserNameSearch` / `UserNameSearchRepository` (and `UserService.searchUserSummaries` across domains), never a new `LIKE`: `first_name` and `last_name` only (never username, email or phone), **word-start** (the typed word begins a name or a later word of it; never the middle of a word), accent- and case-insensitive, every typed word must match in any order, a user with neither name is never a result. Each caller adds only its scope (an id list, "not me"): the global `GET /api/users/search`, the people of a session thread (`SessionService.searchThreadPeople`), later group members and friends. The SQL folds both sides with `immutable_unaccent(lower(x))` (migration `V090`: `unaccent` + `pg_trgm`, the IMMUTABLE wrapper `immutable_unaccent`, two GIN trigram indexes on exactly that expression: change the expression and the planner stops using them). The H2 test schema declares the same function as an alias (`H2Functions`), so ITs prove the query shape and rule; `UserNameSearchPostgresTest` (Docker) proves Postgres's own folding (`đ` included) and that the plan reads the indexes. The query words are only bound parameters, `%`/`_`/`\` in them are escaped (a typed `%` is a percent sign). `searchUserSummaries` returns first + last name only as `fullName` (never the username/email/phone fallback of `getFullName`). Known cost: the later-word branch (`LIKE '% q%'`) has no btree form, so a 2-character query over the whole table may scan; the scoped searches are small.
- **Error codes (U21).** Every client-actionable error in this module throws a coded exception (`new BadRequestException("HEIGHT_OUT_OF_RANGE", msg, Map.of(...))`); codes are registered in `documentation/md/ERROR_CODES.md`. The four friend-state conflicts are `ConflictException` (409), not 400. The generic `User not found` 404s stay un-coded on purpose.
- **Email is optional, phone is a second unique identifier (U23).** `users.email` is nullable and `users.phone_number` is unique E.164 (`+84901234567`); the DB check `chk_users_email_or_phone` requires at least one. Every phone is normalised by `PhoneNumbers.normalize` (Google libphonenumber, default region `VN`: `0901234567` and `+84901234567` are one number; a foreign number needs its `+`) - never write `phoneNumber` any other way. Never hand a null/blank email to `UserRepository.findByEmail*` (Spring Data turns `findByEmail(null)` into `email IS NULL` and would return a phone-only user); the service methods already guard. `getFullName` ends in a masked phone, never null (callers put it in `Map.of`). Codes: `PHONE_ALREADY_USED` (409), `INVALID_PHONE_NUMBER`, `IDENTIFIER_REQUIRED`.
- **Phone status (U25).** `users.phone_status` is `INVALID` / `VALID` / `VERIFIED` (NULL exactly when there is no phone; DB check). `PhoneNumbers.classify` never throws: a number that parses is E.164 with `VALID`, anything else is typed text (cut to 20) with `INVALID`. First-sign-in provisioning saves it as `INVALID` (the Keycloak account already exists, so it cannot refuse); `updateProfile` refuses a changed one with `400 INVALID_PHONE_NUMBER` (U34), except the legacy `INVALID` phone re-sent unchanged. So `INVALID` rows now come only from provisioning and from before U34/A41 (Keycloak's `sc-valid-phone` refuses an unparseable phone at registration and on profile update, so a new one reaches provisioning only if a realm lacks the validator). An `INVALID` phone is **not an identifier** (`IDENTIFIER_REQUIRED` without an email, DB check), is **not unique** (partial unique index `uq_users_phone_number WHERE phone_status <> 'INVALID'`; `existsByPhoneNumber*` ignore it; H2 cannot mirror the index) and never matched. `VERIFIED` is kept when the same number is re-sent and nothing sets it yet. The client shows a hint for a stored `INVALID` phone in Account Settings.
- **Users come from Keycloak (A26).** `User.id` is **assigned** (random UUID by default, the token's `sub` for a provisioned user) and `User implements Persistable<UUID>` with a transient `newEntity` flag; without it `save()` of a preset id goes through `merge` and a `@GeneratedValue` id would be replaced. `provisionExternalUser(ExternalIdentity)` is the get-or-create the `/callback` uses; it returns `ProvisionedUser{user, created}` and A28 sends the welcome email when `created` (username from `preferred_username` (ignored when it contains `@` or is a phone number (A27: the Keycloak username is the identifier the user registered with, the email or the E.164 phone) because `users.username` is public), language only if active, no re-sync of an existing row; **A32:** country / region / location from the register page's token claims, each dropped when invalid (`usableZone`, `usableLocation`) and never a failure, because the Keycloak account already exists when they arrive); `reactivateUser(UUID)` evicts the access-state cache. There is **no local password at all** since U24 (`V083` dropped `users.password_hash`): the password lives only in Keycloak, and `deactivateOwnAccount` / `changePassword` confirm the caller through `AccountConfirmationService` with exactly one proof, the current password (asked of Keycloak through `KeycloakCredentialService`, never compared here) or a code emailed to the account.
- **First sign-in is serialised per subject (A26).** `provisionExternalUser` starts with `UserProvisioningLock.acquire(sub)`: a transaction-scoped Postgres advisory lock `pg_advisory_xact_lock(0x5C01, hashtext(sub))`, a no-op on any other database (the H2 ITs). It is an optimisation; the primary key and the email/phone unique indexes stay the arbiter and auth's one retry covers two different subjects on one email or phone. Advisory locks share one key space per database, so each use takes its own namespace: registry `0x5C01` = user provisioning. Never change a deployed namespace.
- **The per-request active gate (A25).** `UserService.getAccessState(id)` is what `JwtAuthenticationFilter` calls on every authenticated request: Redis (`UserAccessStateCache`, TTL `app.user.access-state-ttl`, 60 s) then the DB. `deactivate()` and `reactivateUser()` evict after commit; a new write to `users.is_active` must call `accessStateCache.evictAfterCommit`, otherwise the change shows only after the TTL. A37: the value is only the active flag (`1`/`0`; the decoder still reads the old `1|USER,ADMIN` form for its TTL); roles are not read here. `UserResponse.roles` is filled by the web layer (`UserController` `/me` and `PUT profile` from the request's authorities, the sign-in and refresh responses from the token). Absent users are not cached.
- **Shoe size is millimetres (U21):** `users.shoe_size_mm` / `shoeSizeMm`, range 10 to 500 (V077 renamed it and multiplied by 10). Never reintroduce `shoeSizeCm`.
- **Confirmation proofs (U24).** `ConfirmationCodeStore` is Redis **state, not a cache** (Redis down = 503, like auth's `ReactivationTicketStore`): 6-digit code, SHA-256 of `user:purpose:code`, 15 minutes, once, 60 s resend lock, 5 wrong tries burn it, bound to its purpose (a deactivate code cannot change a password); the same class counts wrong passwords per user (5 in 15 minutes) so Keycloak's brute-force lock is not tripped by us. The caller is checked active (404) before any proof is read. A user with no password (Google-only) can only use the code; the code needs an email (`VERIFICATION_EMAIL_UNAVAILABLE` for phone-only, auth A22). Email text: `email/confirm_code_{en,vi}.properties` (language from `findPreferredLanguageCode`, English fallback). Tests: `TestKeycloak.registerUser/passwordOf` stand in for the realm; `AccountConfirmationIntegrationTest` mocks `EmailSender` to read the code.
- **Changing the email (U26).** Two steps, both proofs needed: the caller (exactly one of the password or a `CHANGE_EMAIL` code mailed to the CURRENT address) and the new mailbox (`NEW_EMAIL` code mailed to the NEW address, hashed with the exact lowercased address so it cannot confirm another one; `ConfirmationCodeStore.issue/verify` take that `binding`). `UserServiceImpl.changeEmail` holds the row lock, CHECKS the proofs without spending them (`ConfirmationCodeStore.check`; a refusal must not burn a correct code), re-checks the duplicate (a duplicate drops only the new-address code: `discardNewEmailCode`; the caller's proof stays), spends everything last through `purgeAfterEmailChange`, calls Keycloak FIRST (`KeycloakCredentialService.replaceEmail`: the step that can be refused) and writes `users` after. Nothing is rolled back in Keycloak if the database write then fails; the same change repeated completes it (the user's own account is never a duplicate of itself). A duplicate is decided by the A35 key in `auth-impl` plus the `users` table, never by Keycloak's own check alone (it only knows the exact address unless the update carries `email_normalized`). The change also clears a Google picture used as the avatar (`isGoogleImageUrl`; an own avatar stays), resets `google_avatar_checked_at` and publishes `user.profile_updated`; `purgeAfterEmailChange` drops every pending code (a code mailed to the old address must not outlive the change) and the A33 verification cooldown. Needs the realm's `editUsernameAllowed: true` (`infra/scripts/apply-realm-edit-username.sh`) or Keycloak refuses to move the username and the change is a 503. Tests: `UserEmailChangeSpec`, `ChangeEmailIntegrationTest` (`TestKeycloak` keeps emails, attributes and links per user and refuses duplicates like the realm), live `infra/scripts/verify-email-change.mjs`.
- **The region is copied onto the user's sport profiles (A26).** `users.region_id` is the source; `user_sport_profiles.region_id` (sport domain, V139) is a copy so the per-region count needs no cross-domain join. `applyGeoSelection` calls `UserSportProfileService.updateRegionForUser` (`syncProfileRegion`) in the same transaction whenever the region actually changed (set, replaced, or cleared by a country change or `clearCountry`; nothing when it is the same value), so a failed copy rolls the region change back. `updateProfile` takes the user's row lock (`findByIdForUpdate`) for any request that names a country, a region or `clearCountry` (before, only for pictures); that lock is what a new profile's `UserService.getRegionIdForUpdate` waits on, so a profile insert and a region change of one user run one after the other. Any new code that writes `users.region_id` on an existing user must call the same sync under the same lock (sign-in provisioning only creates a new user, which has no profiles yet). Proof on a real PostgreSQL: `RegionCommunityPostgresTest`.
