# U34 · Refuse a phone number that does not parse on profile update

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with auth A41, the Keycloak half; reverses the "saved as typed with INVALID" rule of U25) ·
**Filed:** 2026-12-16, from the AUTH-21 scoping: the owner decided an invalid phone is refused at registration (A41) **and** in Account settings, so the two paths agree.

`PUT /api/users/{id}/profile` with a non-blank `phoneNumber` that `PhoneNumbers.classify` cannot parse answers `400 INVALID_PHONE_NUMBER` and saves nothing, instead of storing the text with `INVALID` (U25). A blank value still clears the phone. The client already has `errors:codes.INVALID_PHONE_NUMBER` in en and vi; check at pickup that Account settings shows it, and drop the "saved as typed, flagged on reopening" hint path (`showInvalidPhoneHint`, the MSW handler's `INVALID` branch and the e2e test of U25) or keep it only for accounts that already hold an `INVALID` phone.

To settle at pickup: what first-sign-in provisioning does with an unparseable phone coming from Keycloak (it cannot refuse: the Keycloak account exists; with A41 that case should stop occurring for new accounts, but an old one can still arrive); existing `INVALID` rows (keep as they are, no backfill); the `IDENTIFIER_REQUIRED` rule for an account with no email; the full consumer census (`UserServiceImpl.updateProfile`, `applyPhone`, `PhoneNumbers`, the client form and its tests and MSW handler, `UserIdentifiersSpec`).

**Decisions at pickup (owner, 2026-12-16, Phase 1; branch: the same `feature/A38-...` branch):**
- An account with **no email** that sets an unparseable phone gets `INVALID_PHONE_NUMBER` (more specific than `IDENTIFIER_REQUIRED`); clearing its only phone with a blank value is still `IDENTIFIER_REQUIRED`.
- A request that **re-sends the phone the account already stores, unchanged**, is not refused, so a legacy account holding an `INVALID` phone can still save its other fields through a client that re-sends everything; only a changed, unparseable phone is refused. The client keeps its hint for those legacy rows.
- **Client in this ticket:** the MSW profile handler refuses an unparseable phone with 400 `INVALID_PHONE_NUMBER`, the U25 e2e test is rewritten to the new rule, and the vi copy of the code is checked; no new UI (the server's code shows through the existing error line).
- Existing `INVALID` rows are left as they are (no backfill).

**Out of scope:** the Keycloak validator (A41); phone verification.

**Tests:** Spock for the refusal and for blank still clearing; an integration test for the real PUT with the coded 400 and the row unchanged.

## Implementation summary (2026-12-16)

**Design as approved.** In `UserServiceImpl.updateProfile`'s phone block, a non-blank phone that `classify` marks `INVALID` throws `PhoneNumbers.invalid()` (`400 INVALID_PHONE_NUMBER`, made package-visible) before any field is touched, so nothing is saved. The exception is the legacy case: the account already stores that exact text with status `INVALID` and the request re-sends it unchanged; it passes and keeps its status. A blank phone on an account with no email is still `IDENTIFIER_REQUIRED`; an unparseable one there is now `INVALID_PHONE_NUMBER`. Javadoc on `UserService.updateProfile`; the phone-status bullet in `modules/user/user-impl/CLAUDE.md` rewritten (it described the old rule).

**Consumer census.** `UserIdentifiersSpec` U25 test (asserted the old rule): updated. The U25 "phone-only account cannot replace its phone with an invalid number" test expected `IDENTIFIER_REQUIRED`: updated to `INVALID_PHONE_NUMBER` (decision 1). Provisioning (`classify` at first sign-in) and the username fallback: compatible as-is. Client `AccountSettingsModal` hint (reads a stored `INVALID` row): compatible. `UserIdentifierConstraintsIntegrationTest` (3 tests asserting the old rule: saved as typed with `INVALID`, an invalid text never colliding with another account, `IDENTIFIER_REQUIRED` for an email-less account): updated here, found only when the full `:server:test` failed on them (the first census grep was cut off at 10 files). MSW profile handler: updated (it also had `/D/g` instead of `/\D/g`, which counted letters, not non-digits; fixed). The client already showed `errors:codes.INVALID_PHONE_NUMBER` in en and vi, so no new string and no I18N-4 row change. No migration; existing `INVALID` rows are not backfilled.

**Tests.** Spock (`UserIdentifiersSpec`): changed unparseable phone refused and nothing saved; phone-only account gets `INVALID_PHONE_NUMBER`; legacy `INVALID` phone re-sent (padded) saves the other fields and keeps `INVALID`; a different unparseable phone on a legacy account is refused; blank clear still `IDENTIFIER_REQUIRED`. Integration (`UserErrorCodesIntegrationTest`, +2, 27 pass): real PUT `555-0100` is 400 `INVALID_PHONE_NUMBER` with the row unchanged; legacy `INVALID` re-sent saves the bio. Mutation check: refusal removed, 3 Spock tests fail, restored. Client e2e `account-settings-unsaved.spec.ts` (7 passed): the U25 test is replaced by a U34 test (refused with the message, dialog stays, corrected number saves).

**E2E.** Affected spec `account-settings-unsaved.spec.ts`: 7 passed. The MSW mock is shared infrastructure, so the full `e2e` project was run with `--workers=2 --timeout=90000`: 332 passed, 1 failed (`session-thread-tags.spec.ts:106`, CLIENT-GL-50, a thread-tagging test that none of this change touches). Re-run alone it passed (2 of 2), so it is a parallel-load flake, not a regression. (An earlier full run was stopped by hand at test 193; its one failure, `a11y.spec.ts` 768px, came from a cold start after the processes were killed and passed on a re-run with a longer timeout.)

**Visual-regression expectation:** no baselined surface touched (no component, locale or token change; a mock handler and an e2e test only), no baseline change expected.

**Not run / not proved.** PostgreSQL itself (the IT uses H2); real Keycloak (A41's half); a real browser session of the refusal message.
