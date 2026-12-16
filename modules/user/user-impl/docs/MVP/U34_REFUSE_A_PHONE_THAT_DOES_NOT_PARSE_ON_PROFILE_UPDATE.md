# U34 · Refuse a phone number that does not parse on profile update

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** none (pairs with auth A41, the Keycloak half; reverses the "saved as typed with INVALID" rule of U25) ·
**Filed:** 2026-12-16, from the AUTH-21 scoping: the owner decided an invalid phone is refused at registration (A41) **and** in Account settings, so the two paths agree.

`PUT /api/users/{id}/profile` with a non-blank `phoneNumber` that `PhoneNumbers.classify` cannot parse answers `400 INVALID_PHONE_NUMBER` and saves nothing, instead of storing the text with `INVALID` (U25). A blank value still clears the phone. The client already has `errors:codes.INVALID_PHONE_NUMBER` in en and vi; check at pickup that Account settings shows it, and drop the "saved as typed, flagged on reopening" hint path (`showInvalidPhoneHint`, the MSW handler's `INVALID` branch and the e2e test of U25) or keep it only for accounts that already hold an `INVALID` phone.

To settle at pickup: what first-sign-in provisioning does with an unparseable phone coming from Keycloak (it cannot refuse: the Keycloak account exists; with A41 that case should stop occurring for new accounts, but an old one can still arrive); existing `INVALID` rows (keep as they are, no backfill); the `IDENTIFIER_REQUIRED` rule for an account with no email; the full consumer census (`UserServiceImpl.updateProfile`, `applyPhone`, `PhoneNumbers`, the client form and its tests and MSW handler, `UserIdentifiersSpec`).

**Out of scope:** the Keycloak validator (A41); phone verification.

**Tests:** Spock for the refusal and for blank still clearing; an integration test for the real PUT with the coded 400 and the row unchanged.
