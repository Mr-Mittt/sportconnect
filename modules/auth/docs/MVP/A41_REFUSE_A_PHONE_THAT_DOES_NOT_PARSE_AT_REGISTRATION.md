# A41 · Refuse a phone number that does not parse, at registration and on profile update in Keycloak

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with `user` U34, the backend half, and client AUTH-21, which only trims the field) ·
**Filed:** 2026-12-16, from the AUTH-21 scoping. Owner decision (2026-12-16) **reverses the A27 decision of 2026-10-16** ("the phone never blocks a registration"): an email with a phone number that does not parse used to register and save the phone as typed with status `INVALID`; now the invalid phone is refused. Owner answers: refuse in both Keycloak and the backend (U34); existing accounts with an unparseable phone accept being stopped once; phone-only sign-up stays allowed (it needs a number that parses).

The phone validator of the extensions JAR (`infra/keycloak-extensions`, `sc-unique-phone` / `PhoneRules`) refuses a **non-blank** `phoneNumber` that `PhoneRules` cannot parse (same libphonenumber rule, default region VN, as the backend's `PhoneNumbers`), with a new message key in the theme-resources `messages_en` and `messages_vi` (the register page and the update-profile page show Keycloak's field error as they already do). A blank phone is still fine when an email is present; `sc-email-or-phone` is unchanged. The realm file does not change (the validators are already on the attribute), but the JAR does, so a Keycloak restart locally and the box release plus `apply-realm-production.sh` on the box carry it.

To settle at pickup: the consequence for existing accounts: Keycloak's `VERIFY_PROFILE` stops a user whose stored phone fails validation, once, at the next sign-in on "Update Account Information" (accepted by the owner; count the affected users in production before releasing); whether the phone-login authenticator and the unique-phone check need a second look; the live check script (`verify-phone-rules.mjs`) gains the refusal cases; the A27 ticket and `modules/user/user-impl/CLAUDE.md` § Phone status get a delta.

**Decisions at pickup (owner, 2026-12-16, Phase 1; same `feature/A38-...` branch):**
- A **new validator `sc-valid-phone`**, placed before `sc-unique-phone` on `phoneNumber`, so the message is "not valid", not "already used" (this reverses the ticket's first draft, which said "no realm change"; the realm script, apply script, realm file and `apply-realm-production.sh` carry it).
- Message key `phoneNumberInvalid`, en "That phone number doesn’t look right. Check it and try again." and vi "Số điện thoại này không hợp lệ. Vui lòng kiểm tra lại." (the app's own copy for `INVALID_PHONE_NUMBER`).
- An existing account whose stored phone does not parse is stopped once at its next sign-in (no "unchanged is exempt" rule, unlike U34: the stop is how it gets fixed); the box notes carry a pre-release count, `SELECT count(*) FROM users WHERE phone_status = 'INVALID'`.
- Tests: validator unit tests, new refusal cases in `verify-phone-rules.mjs`, a Keycloak redirect e2e for the register page message.

**Out of scope:** the backend (U34); trimming (AUTH-21); verifying a phone by SMS or code; clearing the existing invalid phones.

**Tests:** the extension's unit tests for the validator; `verify-phone-rules.mjs` before and after; the Keycloak redirect e2e for the register page message.

## Implementation summary (2026-12-16)

**Design as approved.** A new validator `sc-valid-phone` (`ValidPhoneValidator`, message key `phoneNumberInvalid`, en and vi) refuses a non-blank `phoneNumber` for which `PhoneRules.toE164` is null (libphonenumber, default region VN, the backend's `PhoneNumbers` rule). It is registered in `META-INF/services/org.keycloak.validate.ValidatorFactory`, added to the `phoneNumber` attribute by `realm-phone-rules.mjs` (`api` mode; the committed realm file got the same one entry), so the register page, "Update Account Information" and the admin API all refuse. `UniquePhoneValidator` now skips a phone that does not parse, so one bad phone shows one error (before, the raw text was compared as typed). `PhoneRules` and `UniquePhoneValidator` Javadoc corrected (they said a phone is never refused for its format). `sc-email-or-phone` and the phone-login, normalizer and registration-username steps are unchanged (they only see phones that passed validation).

**Consumer census.** `ValidatorsSpec` "an unparseable phone is compared as typed": replaced. `verify-phone-rules.mjs` section 5 (asserted an email with an unparseable phone registers): rewritten, plus an admin-API refusal case. Backend (reads the token claim; U34 covers Account settings), theme (shows Keycloak's field errors as they are): compatible as-is. Existing accounts whose stored phone does not parse are stopped once at their next sign-in on "Update Account Information" (owner's decision; no "unchanged is exempt" rule, unlike U34).

**Tests.** Extension Spock `ValidatorsSpec` (28 pass, +3: unparseable phones refused with `phoneNumberInvalid`, valid/blank/none not refused, the unique check skips an unparseable phone); mutation check (refusal disabled: 5 fail, restored). Live: `verify-phone-rules.mjs` against a throwaway Keycloak on :8082 built from this branch (JARs + the committed realm file), ALL CHECKS PASSED (the new cases: an email with `ext-...` refused with the message and no "already used", no account created, a phone-only unparseable refused, the admin API refuses a change to an unparseable phone). Keycloak redirect e2e: the new test `A41: an email with a phone number that does not parse is refused on the register page` passes (its first run failed on my own wrong URL assertion, fixed; the other 14 passed in the same run).

**E2E.** Keycloak redirect spec: 14 passed in the full run plus the A41 test re-run alone against the same Keycloak (1 passed). The app's own `e2e` project is not affected (no app change).

**Visual-regression expectation:** no baselined surface touched (extension messages and a Keycloak e2e test only), no baseline change expected.

**Production.** `PRODUCTION_DEPLOYMENT_GUIDE.md` step 5 says the phone rules were never re-run on the live realm (INFRA-14 owns it). If `sc-unique-phone` is not on the live realm, A41 does nothing there until `apply-realm-phone-rules.sh` runs through the tunnel; the box notes say so and ask for the pre-release count.

**Not run / not proved.** The box (nothing run there); the real Google sign-in path (a Google account has no phone attribute, so it does not reach the validator); a user's stored invalid phone being stopped at sign-in on a real Keycloak (VERIFY_PROFILE behavior is Keycloak's, as for A38; not exercised here).
