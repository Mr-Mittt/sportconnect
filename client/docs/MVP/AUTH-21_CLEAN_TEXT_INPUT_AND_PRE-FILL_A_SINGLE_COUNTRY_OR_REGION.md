# AUTH-21 · Clean text input on sign-up and Account settings, and pre-fill a single country or region

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (A38 and ACCOUNT-8 are on the same branch; U33 is the server half) ·
**Filed:** 2026-12-16, from the owner's review of the sign-up form while A38 was being finished: text fields accept a leading space, a required field can be left as spaces, only one country exists but the form does not pre-fill it, and Account settings saves "bao     " and shows it again on reopening.

**Sign-up form (the Keycloakify theme, `client/keycloak-theme`):**
- Email, first name, last name and phone number ignore a space typed at the start, including in an empty field.
- On leaving a field the value is trimmed and written back into the input. Email and first name are the required fields: an empty value after the trim shows the required message under the field (en and vi). Last name and phone are trimmed but never show a required message.
- Email gets no `*` and no required message of its own: the server's email-or-phone rule (A27) decides, and the realm is unchanged (owner, 2026-12-16: "we can drop the (*) required on email point").
- When the country list has exactly one option, it is pre-filled; when the chosen country has exactly one region, the region is pre-filled too. A pre-fill never overwrites a value the user picked or a stored one: it applies only while the field is empty and untouched.

**Account settings (`AccountSettingsModal`) and every other user of the shared geo fields:**
- First name, last name, username and phone are trimmed on leaving the field and again in the saved payload; the bio loses only trailing spaces and blank lines (inner spaces and line breaks stay).
- The single-country and single-region pre-fill (same rule) applies to `useGeoLocaleFieldsData` and so to every form that uses it (Account settings, create group, and the others the census finds), not only to sign-up (owner, 2026-12-16).

**Not changed / facts checked at filing:** the phone is not verified anywhere: it is normalised (libphonenumber, default region VN) and saved as `VALID`, or as typed with `INVALID` when it does not parse, and never refused for its format (A27 decision, 2026-10-16); an email with an invalid phone registers by design. `VERIFIED` exists in the schema but no code sets it.

**Phone decisions (owner, 2026-12-16, scoping):** an email with an invalid phone number should be refused, both at registration and in Account settings, and phone-only stays allowed with a number that parses. That reverses A27's "never blocks" rule and is **not built here**: auth **A41** (Keycloak validator) and user **U34** (backend) are filed; accounts that already hold an unparseable phone accept the one-time Keycloak "Update Account Information" stop. This ticket only trims the phone field.

**Out of scope:** the server's own trimming (filed as `user` ticket U33); the invalid-phone refusal (A41, U34); marking email required in the realm; any phone verification; the register page's phone wording (AUTH-18).

**Tests:** Vitest for the trim and leading-space helpers, the Account settings payload and the pre-fill rule (including "never overwrites a pick or a stored value"); theme stories; the Keycloak redirect e2e for the sign-up behaviour; an account-settings e2e case; baselines derived from the final diff into `BASELINE-UPDATE-7`.

## Implementation summary (2026-12-16)

**Built.**
- `client/src/shared/lib/cleanText.ts` (+ test): `stripLeadingSpace`, `trimText` and `trimBio` (the bio loses only trailing spaces and blank lines). Used by `AccountSettingsModal` (first name, last name, username and phone are trimmed on blur and again in the saved payload; the bio on save) and by `profileEditDraft`.
- `useGeoLocaleFieldsData` pre-fills the only country and then the only region while the field is empty and untouched (never over a pick or a stored value); `GroupGeoFields` and `CreateGroupModal` follow, so Account settings, the complete-your-profile dialog and Create group get it; the group settings and the join-group filter keep their own behaviour.
- Keycloak theme (`client/keycloak-theme`): `useCleanTextInputs` (email, first name, last name, phone: no leading space, trim on leaving, written back into the input; first name and email show the required message when empty after the trim), used by `UserProfileFormFieldsWithGeo`; `RegisterGeoFields` pre-fills the single country and region. Email shows no `*` and no required message of its own (the A27 rule decides).

**Tests.** Vitest for `cleanText`, `useCleanTextInputs`, `useGeoLocaleFieldsData`, `GroupGeoFields`, `AccountSettingsModal`, `CompleteProfileDialog`: the wide Vitest run was green (267 files, 2,581 tests). E2E: `account-settings-unsaved.spec.ts` (the last-name case: a leading space is ignored, blur trims, the `PUT` carries the trimmed value) and, in `redirect.spec.ts`, the two AUTH-21 tests (clean text; single country and region pre-fill); the Keycloak redirect e2e passed 17 of 17 on a throwaway Keycloak (2026-12-16), and the full `e2e` project 332 passed, 1 failed (`session-thread-tags:106`), which passed alone (a flake, not this change).

**E2E:** `client/docs/E2E_OVERVIEW.md` has the AUTH-21 rows and counts.

**Visual-regression expectation:** no existing baseline is expected to change. The pre-fill only acts when the list has exactly one country or region; the visual fixtures serve two countries (Vietnam, Singapore), so no baselined form pre-fills, and the trim has no visual effect. The one baseline change found while closing this ticket belongs to A38 (three new `auth-theme-register-first-name-required-*` files), recorded in `BASELINE-UPDATE-7`.

**I18N-4 census:** not applicable: no new user-visible text: the required message on the sign-up form is Keycloakify's own client-side check (its existing en/vi message) now seeing the trimmed value, and no server error is shown by the changed forms.

**Box:** the theme JAR is part of the box image; `BOX.md` carries the line (no realm change). The sign-up retry bug found while testing this ticket is auth A42 (committed separately).

**Not run:** the theme rebuilt on the box; the `client-visual` dispatch (BASELINE-UPDATE-7 stays open for the release).
