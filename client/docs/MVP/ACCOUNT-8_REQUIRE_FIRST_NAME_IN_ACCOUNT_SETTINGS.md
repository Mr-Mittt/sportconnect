# ACCOUNT-8 · First name is required when editing the profile in account settings

**Status:** `DONE (2026-12-16)`
**Type:** Enhancement · **Depends on:** none (pairs with auth A38) ·
**Filed:** 2026-11-11, from SESSION-49: the client's default session title uses the signed-in
user's `firstName`, which is optional today. SESSION-49 accepts that as a known gap; this closes
it for the profile edit path.

The form that edits the user's name rejects an empty first name, with the field marked required,
inline error text and en and vi copy (`client/CLAUDE.md` § i18n). If the backend `user` module also
accepts an empty first name on `PUT` of the profile, that is a backend change to settle at pickup:
a coded error (C12) and its `errors:codes` entry, in this ticket or a filed `user` ticket.

To settle at pickup: what an existing account with an empty first name sees (the form should block
saving until it is filled, without blocking unrelated settings); the I18N-4 census row for this
form (`documentation/md/I18N_READINESS.md`).

**Decisions at pickup (owner, 2026-12-16, Phase 1):**
- **Client-only.** The backend still accepts an empty first name on `PUT /api/users/{id}/profile` (`@Size(max = 100)` only); that check is filed as `user` ticket **U32** (`modules/user/user-impl/docs/BACKLOG_MVP.md`). Until it lands an API client can still save one.
- **The error shows on Save, not before.** Save stays enabled when the form is dirty; saving with an empty or whitespace-only first name shows the inline error under the field, moves focus to it, and sends nothing. An account that already has an empty first name sees the required mark but no error until it saves.
- **Scope change (owner, 2026-12-16): `maxLength={100}` on the First name input**, the same limit as the server (`UpdateProfileRequest`, `users.first_name`), so nobody can type past it. Last name is not changed here.
- **The `errors:codes` en/vi entry for `FIRST_NAME_REQUIRED` (the code U32 throws) belongs to this ticket** (owner, 2026-12-16): a save the server refuses with that code shows it under the First name field, with the same text as the client-side check. U32 is built first, on the same branch.
- The only first-name field is in `AccountSettingsModal` (`EditProfileModal` has none).

**Out of scope:** the Keycloak register page (auth A38); last name. The server check (U32). The 255 (Keycloak) against 100 (app) first-name limit mismatch is not part of this ticket.

**Tests:** Vitest for the validation and its en/vi messages; an e2e case if the account-settings
flow already has a spec; consumer census of every place that builds a name from `firstName`.

## Implementation summary (2026-12-16)

**Design as approved (Phase 3).** In `AccountSettingsModal` the first name is checked on Save only when the payload would send it (`profilePayload.firstName` present and `trim() === ''`): the modal sets `firstNameError`, moves focus to `#account-settings-first-name` and does not call `onSave`. Typing clears the error. The same check guards the unsaved-changes prompt's Save (it closes the prompt first so the field's error is the thing on screen). The field has `maxLength={100}` (`MAX_FIRST_NAME_LENGTH` in `features/profile/types.ts`, the server's limit), `aria-required`, `aria-invalid` and `aria-describedby`, and its label reads "First name *". An account whose stored first name is already empty and who does not touch the field sends no `firstName`, so it can still save other fields.

**i18n.** `accountSettings:field.firstNameRequired` and `errors:codes.FIRST_NAME_REQUIRED`, both with the same text, en ("Your first name can't be empty.") and vi ("Tên không được để trống."). The server's refusal (U32) reaches the existing bottom `role="alert"` line through the usual `errors:codes` mapping; I18N-4 census row updated. The MSW profile handler answers 400 `FIRST_NAME_REQUIRED` for a blank first name, like U32.

**Decisions (owner, 2026-12-16).** Client-only; error on Save; `maxLength` 100; the server check is U32 (built first, same branch).

**Tests.** Vitest (`AccountSettingsModal.test.tsx`, +5): empty and spaces-only are not sent, with error and focus; typing clears it and a valid name saves; an empty stored first name can still save a bio change; the field is required with `maxlength` 100. Existing exact label queries became `/^First name/` and `/^Tên \*$/` because of the mark (also `App.test.tsx`). Mutation check: with the blank check and `maxLength` removed, 4 tests fail; restored. tsc and eslint clean on the touched files. Storybook story `FirstNameRequired` (play function). Not opened in a browser or Storybook here.
- **E2E:** affected specs (`account-settings-unsaved` with the new ACCOUNT-8 case, `profile-journey`, `user-errors`, `account-change-email`, `account-change-password`, `account-deactivate`, `a11y`): 70 passed, 1 failed (`account-change-password` "the right current password...", a 30 s timeout under the serial run); that spec re-run alone: 11 passed, so a load flake, not a regression. Full e2e: CI. `E2E_OVERVIEW.md` updated.
- **Visual-regression expectation:** baselines `account-settings-default-{375,768,1280}.png` and `account-settings-email-{375,768,1280}.png` change (the label gains the required mark), recorded in `BASELINE-UPDATE-7`; every other baseline must come back byte-identical. Visual regression was not run here.
- **Notification use case:** none.

**Not proved.** Real-backend run of the form against U32 in a browser; the vi copy was not reviewed by a native speaker; the error is not shown before Save for accounts that already have no first name (decision).
