# i18n Readiness

A running list of considerations for **app-wide i18n** (static UI copy, a locale switcher,
`User.preferredLocale`) — collected here so they don't stay buried in whichever ticket first raised
them. **No app-wide i18n is built, or even designed, anywhere in this codebase yet.** There is no
i18n library in `client/package.json`, and the only trace of the idea is one unanswered question in
`documentation/md/ARCHITECTURE_PROPOSAL.md` ("Multi-language Support: Do you need
internationalization?"). This file exists so that when it's finally scoped, there's already a real
list of concrete interactions and gotchas to design against instead of starting from a blank page —
same purpose as `documentation/md/NOTIFICATION_USE_CASES.md` for the notification feature.

**Do not confuse this with the attribute-schema localization already built (A13).** That one is a
narrower, already-shipped mechanism — see [Relationship to A13](#relationship-to-a13-attribute-schema-localization)
below for exactly how the two interact and where they must not diverge.

## How to use this file

- Log a new consideration whenever an i18n-relevant gotcha, interaction, or open question comes up
  anywhere — a ticket, a `/vision` session, a bug write-up — and isn't resolved on the spot. Don't
  leave it as a loose bullet in that doc; add it here too, with a pointer back to the source.
- Entries are numbered `I18N-<n>`, sequential, never reused even if a consideration turns out moot.
- Status values: `CANDIDATE` (logged, not yet decided) · `CONFIRMED` (product/design decision made,
  still not built) · `BUILT` (shipped, link the ticket) · `MOOT` (considered and no longer applies —
  say why).
- When app-wide i18n is eventually scoped, this file is the starting input — every open entry
  becomes a concrete constraint the design has to satisfy, not a fresh brainstorm.

---

## Relationship to A13 (attribute-schema localization)

`modules/sport/sport-impl` already ships locale-aware content — per-sport attribute labels
(`SportAttributeSchema.label`, A13) — but via a mechanism that will *not* generalize to static UI
strings without deliberate work:

- **Resolved server-side, not bundled client-side.** The server reads `Accept-Language` and returns
  one string per node; the client never receives the full set of translations for a label the way a
  static i18n bundle ships every locale up front. This is the right call for A13 specifically —
  labels are admin-authored, dynamic content the client can't know about ahead of a fetch — but it
  is the *opposite* of how most static-string i18n libraries work (they bundle every locale
  client-side and switch instantly, no network round trip).
- **Locale codes are BCP 47** (`en`, `vi`, `en-US`, `vi-VN`), deliberately not the ISO 3166 country
  code (`vn`) mistake. Whatever app-wide i18n solution is picked must use the same code system —
  two different locale-code schemes living side by side in the same app would be its own bug class.
- **No `User.preferredLocale` field exists.** A13's design doc (§7.5) named this as a future
  override for `Accept-Language`-based resolution but deliberately did not build it, since nothing
  needed it yet. App-wide i18n's locale switcher is the natural moment this actually gets built — and
  once it exists, A13's resolver should almost certainly be extended to consult it too, not just
  `Accept-Language`, so a signed-in user's chosen language is consistent between the UI chrome and
  the attribute labels next to it.

## Considerations

### I18N-1 · No app-wide i18n exists — this file's own reason to exist
**Date added:** 2026-08-24
**Status:** `CONFIRMED` (2026-09-25 — scoped as client **CLIENT-I18N-1**, which supersedes the old V1 `I18N-1` placeholder ticket; design in `documentation/md/REFERENCE_DATA_DESIGN.md` § 9)
**Source:** `documentation/md/ARCHITECTURE_PROPOSAL.md`'s unanswered "Multi-language Support" question, surfaced while scoping A13

Nothing is built or designed. Whoever picks this up first needs to answer, at minimum: which
library (see I18N-8), where translation bundles live, how the locale is detected/selected, and
whether it's a v1-MVP requirement or a later phase.

### I18N-2 · The UI's chosen locale must drive `Accept-Language` on attribute-schema requests
**Date added:** 2026-08-24
**Status:** `CONFIRMED` (2026-09-25 — built by **CLIENT-I18N-1**: an `apiClient` interceptor sends `Accept-Language` from the in-app locale, and locale-dependent query keys include it)
**Source:** A13 (`modules/sport/sport-impl/docs/MVP/A13_LOCALIZED_ATTRIBUTE_SCHEMA_LABELS.md`)

Whatever mechanism app-wide i18n uses to pick the in-app language (URL locale prefix, cookie,
explicit switcher backed by local state) is *not* automatically what the browser sends as
`Accept-Language` — that header reflects OS/browser settings by default. If the two diverge (a user
picks Vietnamese in-app on an English-configured browser), the sport-attribute labels client `SPORT-2`
renders would silently resolve to the wrong language unless the client explicitly overrides the
`Accept-Language` header on that request to match the in-app selection. (`Accept-Language` is not on
the Fetch spec's forbidden-header list, so this is possible — worth a quick live confirmation at
implementation time rather than taken purely on faith here.) If a query library like TanStack Query
is used for that fetch (per `client/CLAUDE.md`), the query key must include the active locale, or
switching languages won't trigger a refetch and will keep serving the previous language's cached
response.

### I18N-3 · `User.preferredLocale` doesn't exist yet — building it here should also wire it into A13
**Date added:** 2026-08-24
**Status:** `CONFIRMED` (2026-09-25 — backend **A24**, `modules/sport/sport-impl`. Correction to the entry below: the stored language is the **existing** `UserPreference.language` column, validated against the new `languages` table by **U16**, not a new `User.preferredLocale` field. Only an *explicitly stored* language should override `Accept-Language`; the auto-created default `"en"` must not.)
**Source:** A13 design doc §7.5

A13 explicitly deferred a persisted per-user locale preference. If app-wide i18n adds a locale
switcher with server-persisted state (so the choice survives across devices/sessions, not just
`localStorage`), that's the same field A13 already anticipated. Whoever builds it should update
`SportAttributeSchemaLabelResolver` to prefer `User.preferredLocale` over `Accept-Language` when the
caller is authenticated and has one set, rather than treating the two as unrelated.

### I18N-4 · Backend-authored, user-facing strings are English-only today
**Date added:** 2026-08-24
**Status:** `BUILT` (2026-10-08 — every cell of the error-handling program is `DONE`, CLIENT-ERR-9 being the last; it was `CONFIRMED` on 2026-10-02 — direction 1 chosen: stable error codes + client-owned en/vi copy, no backend message catalog. Delivered through the error-handling program: global handling first, then a per-module audit that defines codes, then client adaptation. Design, phases and ticket tracker: `documentation/md/ERROR_HANDLING_DESIGN.md`. Contract in common **C12**, client foundation **CLIENT-ERR-1**, per-module Phase B/C pairs listed there; auth **A8** was folded in as the auth audit.)
**Source:** surfaced while scoping A13's resolution split (raw vs. resolved responses)

`ApiResponse.message` and every domain exception's message (`BadRequestException`,
`ForbiddenException`, etc.) are hardcoded English strings, returned directly over the wire and, in
several places, rendered close to as-is by the client. Once the UI is localized, an English error
toast next to a translated form is a visible seam. Two directions to choose between when this is
scoped, not decided here:
1. The client stops displaying `message` directly for known error cases and maps a stable error
   *code* to its own translated copy instead (the backend would need to start returning codes, not
   just prose, for at least the cases the client wants to localize).
2. The backend grows a message catalog and does `Accept-Language`-based resolution for its own
   error/validation messages — a generalized version of what A13 built specifically for schema
   labels, at a much larger surface area (every `throw new BadRequestException(...)` site in the
   app today). A13's own resolution mechanism (`Locale` param, Spring's default
   `AcceptHeaderLocaleResolver`) is reusable as-is; what A13 doesn't give for free is a catalog for
   *developer-authored, fixed* strings the way A13's per-document `Map<String,String>` fits
   *admin-authored, dynamic* labels — the natural fit here is Spring's own `MessageSource` +
   `.properties` bundles (and Jakarta Validation's `{key}`-style `@Size(message=...)` resolution
   against the same bundle), not a bespoke resolver. The real size of this direction is rewriting
   every throw site to a message key and authoring every translation, not the plumbing.

**Consumer census (2026-09-29, from the `login`/`register` follow-up discussion at CLIENT-I18N-2's
pickup) — every client form currently showing a server-authored message verbatim, kept updated as
each client localization ticket (`CLIENT-I18N-3`/`4`/`5`/beyond) touches new ground, so this list is
current whenever I18N-4 itself finally gets scoped:**

| Page | Form/flow | Hook | Phase C ticket |
|---|---|---|---|
| `/auth/callback` (AUTH-14: `/login` and `/register` are redirects to Keycloak) | Finish the sign-in: `AUTH_CODE_INVALID`, `ACCOUNT_DEACTIVATED` (opens the re-activate dialog, whose failure `REACTIVATION_TICKET_INVALID` shows inside it), `SERVICE_UNAVAILABLE` and the other codes via `errors:codes` in the error view | `useAuthCallback`, `useReactivate` | CLIENT-ERR-2, AUTH-10, AUTH-14 (done 2026-10-15) |
| Keycloak-hosted pages (AUTH-15 theme: sign-in, register, forgot/reset, update-password, verify-email, OTP, recovery codes, error, logout confirm, page expired, authenticator select) and, since A28, the reset and verification emails (Keycloak's email theme `infra/keycloak/themes/sportconnect/email`, en and vi) | Not client forms, but they show server text: the wrong-password alert, field validation errors and profile-attribute labels are rendered by **Keycloak** from `messages_<lang>.properties`, which `keycloakify build` generates from the theme's `messages_vi.ts` (a statically evaluable literal); everything else comes from the theme's own en/vi layer (`keycloak-theme/src/login/messages/`, plus the client's `login.json`). A key missing in vi falls back to English silently, so `messages.test.ts` checks coverage | `keycloak-theme` (no client hook) | AUTH-15 (done 2026-10-15) |
| Any page (avatar dropdown, `/admin`) | Log out: a 503 `SERVICE_UNAVAILABLE` keeps the session and opens the `logoutFailed` dialog (client copy, no server text) | `useLogout` | AUTH-14 (done 2026-10-15) |
| Any page (avatar dropdown) | Account Settings modal (ACCOUNT-1 — was the `/profile` Edit Profile modal's body) | `useEditProfileSave` (wraps `useUpdateMyProfile` + `useUpdateMyPreferences`) | CLIENT-ERR-3 (done 2026-10-05); ACCOUNT-8 (2026-12-16): a blank first name is refused on the field before sending (`accountSettings:field.firstNameRequired`), and the server's `FIRST_NAME_REQUIRED` (U32) shows through `errors:codes` like every other code |
| Any page (opens after sign-in while the profile has no country) | Complete-your-profile dialog (AUTH-16): a rejected country or region shows in the hint line from `errors:codes` (`GeoLocaleLocationHint`), anything else the shared classifier line; its own copy (title, notice, Save, Skip) is `sharedDialogs:completeProfile.*` in en and vi | `useEditProfileSave` (the Account Settings save) | AUTH-16 (done 2026-10-15) |
| Any page (avatar dropdown) | Account Settings > Deactivate account (confirm dialog, two methods since ACCOUNT-6: the password, or an emailed code; `CURRENT_PASSWORD_INCORRECT`, `PASSWORD_ATTEMPTS_EXCEEDED`, `VERIFICATION_CODE_*`, `VERIFICATION_EMAIL_UNAVAILABLE`, `VERIFICATION_RESEND_TOO_SOON` and `CONFIRMATION_REQUIRED` all come from `errors:codes`, a 429 without a code from `errors:category.RATE_LIMITED`, anything else the shared classifier line; the method labels and countdown copy are `accountSettings:confirm.*`; a 503 `SERVICE_UNAVAILABLE`, on the deactivation or on sending the code, shows the shared "this service isn’t available right now, try again later" line and keeps the typed password or code, ACCOUNT-7) | `useDeactivateAccount` | ACCOUNT-4 (done 2026-10-13), ACCOUNT-7 (503 line) |
| Any page (avatar dropdown) | Account Settings > Change password (dialog, two methods since ACCOUNT-6 as in the deactivate row; a wrong current password shows on the password field, a wrong or expired code on the code field, `NEW_PASSWORD_REJECTED` on the new-password field, anything else the shared classifier line; the 8-character minimum and the confirm match are client-side hints in `accountSettings:changePasswordDialog.error.*`; a 503 `SERVICE_UNAVAILABLE` on the change or on sending the code shows the shared try-again-later line and keeps what was typed, ACCOUNT-7) | `useChangePassword`, `useConfirmationCode` | ACCOUNT-3 (done 2026-10-13), ACCOUNT-6 (done 2026-10-19), ACCOUNT-7 (503 line) |
| Any page (avatar dropdown) | Account Settings > Email row and Change email dialog (ACCOUNT-7): the caller's proof as in the two rows above (`CURRENT_PASSWORD_INCORRECT`, `PASSWORD_ATTEMPTS_EXCEEDED`, `VERIFICATION_CODE_*` of the current address shown on the proof code); `VERIFICATION_CODE_*` of the new address (the backend says which in `errorParams.purpose`) on the new-address code input; `EMAIL_ALREADY_REGISTERED`, `NEW_EMAIL_SAME_AS_CURRENT` and the failed Verify (also `NEW_EMAIL_CODE_LIMIT_REACHED`, `VALIDATION_FAILED`, 503) under the address input, `VERIFICATION_RESEND_TOO_SOON` as a quiet countdown; anything else, and a 503 on the update, as a general line (`SERVICE_UNAVAILABLE`: the shared try-again-later copy). The verification link of the row has its own strings (`accountSettings:verifyEmail.error.*`, `VERIFICATION_EMAIL_UNAVAILABLE` and a generic line) because the shared copy of those codes talks about a code; a 503 there uses the shared line. Dialog copy is `accountSettings:changeEmailDialog.*`, row copy `accountSettings:email.*` | `useChangeEmail`, `useEmailChangeCode`, `useEmailVerification`, `useConfirmationCode` | ACCOUNT-7 |
| `/admin/feedback` | Admin feedback list (CLIENT-FEEDBACK-2): read only (`GET /admin/feedback`); the admin area is English-only like its other pages, and the page shows a fixed "Could not load feedback." line with Retry, never server text | `useAdminFeedback` | CLIENT-FEEDBACK-2 (done 2026-12-22) |
| Any page (nav row from `md`, TopBar icon below `md`) | Feedback dialog (CLIENT-FEEDBACK-1): `POST /feedback` shows `errors:codes.FEEDBACK_MESSAGE_REQUIRED`, `FEEDBACK_MESSAGE_TOO_LONG` (`{{max}}`) and `FEEDBACK_RATE_LIMITED` (`{{seconds}}`) in the dialog's alert, never the server text; the typed text is kept | `useSubmitFeedback` | CLIENT-FEEDBACK-1 (done 2026-12-22) |
| `/profile` | Edit Profile modal (ACCOUNT-1, CLIENT-MEDIA-1 — avatar and cover are uploads) | `useUpdateMyProfile` for the save (coded message, else the server text); `useImageUpload` for the upload, which shows only `errors:codes.<CODE>` (the 12 server `MEDIA_*` codes plus the client's `MEDIA_UPLOAD_FAILED`) or a generic localized line, never server prose | CLIENT-ERR-3 (done 2026-10-05); CLIENT-MEDIA-1 |
| `/groups` | Group pictures (CLIENT-MEDIA-2): Settings > General > Pictures (owner/admin, applied at once: `useSetGroupPicture` / `useRemoveGroupPicture`, coded message via `getCodedErrorMessage`, else `groups:pictures.applyError` / `removeError`) and the create form (the upload shows only `errors:codes.<MEDIA_*>` or the generic line; a picture the apply fails for after the group exists is the toast `groups:pictures.partialFailure`, client copy) | `useSetGroupPicture`, `useRemoveGroupPicture`, `useApplyGroupPictures` | CLIENT-MEDIA-2 |
| `/groups` | Fund tab > Payment details dialog (CLIENT-GROUP-FUND-6, Treasurer only): `PUT /fund/payment-info` shows `errors:codes.GROUP_FUND_TREASURER_ONLY` and `GROUP_FUND_PAYMENT_FIELD_TOO_LONG` (`{{max}}`) in the dialog alert via `getCodedErrorMessage`, else `groups:fund.payment.form.saveFailed`; the QR attach and remove show the code's copy else `qrFailed`; the QR upload shows only `errors:codes.<MEDIA_*>` or the generic line; typed text is kept | `useSetFundPaymentInfo`, `useSetFundPaymentQr`, `useRemoveFundPaymentQr`, `useImageUpload` | CLIENT-GROUP-FUND-6 |
| `/matches` | Session reminders dialog (CLIENT-SESSION-85): `POST /session-reminders` shows `errors:codes.SESSION_REMINDER_TIME_INVALID`, `SESSION_REMINDER_DATE_PAST`, `SESSION_REMINDER_NO_SPORT_PROFILE`, `SESSION_REMINDER_NO_REGION` and `SESSION_REMINDER_LIMIT_REACHED` in the add form's alert through `getCodedErrorMessage` (a failure with no coded copy shows the form's own static line; the global toast is off, `errorDisplay: 'inline'`); `DELETE /session-reminders/{id}` reports `SESSION_REMINDER_NOT_FOUND` through the global handler's coded copy. The form also checks the same rules before sending (`session:reminders.form.validation.*`) | `useCreateSessionReminder`, `useDeleteSessionReminder` | CLIENT-SESSION-85 (done 2026-12-24) |
| Account Settings (any page) | Notifications switch (CLIENT-PWA-2): `PUT /notifications/push-subscriptions` refused with `PUSH_ENDPOINT_NOT_ALLOWED` (400) shows `errors:codes.PUSH_ENDPOINT_NOT_ALLOWED` in the section's alert via `getCodedErrorMessage`, any other failure shows `accountSettings:push.error.generic`; `GET /notifications/push/public-key` answering 503 `PUSH_NOT_CONFIGURED` (en and vi copy added) hides the section instead of showing text; the sign-out `DELETE` and the silent re-register are best effort and show nothing. No server prose is shown | `usePushSubscription` (`enable`) | CLIENT-PWA-2 (done 2026-12-27) |
| `/profile` | Settings tab — per-sport profile editor | `useUpdateSportProfile` | CLIENT-ERR-4 (done 2026-10-05) |
| `/profile` | Settings tab — deactivate/reactivate a sport profile | `useDeactivateSportProfile` | CLIENT-ERR-4 (done 2026-10-05) |
| Every page | Add sport (modal, session modals), reactivate nudge, status-confirm dialog | `useAddSportProfile` (via `getCodedErrorMessage` -> `errorText`) | CLIENT-ERR-4 (done 2026-10-05) |
| `/friends` | Send / accept / decline / cancel friend request (toast) | `useSendFriendRequest`, `useAcceptFriendRequest`, `useDeclineFriendRequest`, `useCancelFriendRequest` | CLIENT-ERR-3 (done 2026-10-05) |
| `/friends` | Unfriend dialog | `useUnfriend` (via `useFriendsPageData.unfriendErrorText`) | CLIENT-ERR-3 (done 2026-10-05) |
| Groups page | Invite Friend modal | `useInviteFriendModalData` (`onCodedError` -> `GroupActionErrorDialog` pop-up; uncoded keeps the row line) | CLIENT-ERR-5 (done 2026-10-06) |
| Groups page | Join Group modal | `useJoinGroupModalData` (`onCodedError` -> `GroupActionErrorDialog` pop-up; uncoded keeps the modal line) | CLIENT-ERR-5 (done 2026-10-06) |
| Groups page | "Ask to join" on a suggested group card (CLIENT-GROUP-DISCOVERY-1), in the section and in the Join Group dialog | `GroupsPage` (`sendJoinRequest` -> `askToJoinMutation.mutate(..., { onError: showActionError })` for the section, `useJoinGroupModalData` (`onCodedError`) for the dialog -> `GroupActionErrorDialog` pop-up, one dialog for both and for Withdraw; the sport gate before it uses the add-sport and reactivate dialogs' own copy; a failed load shows its own en/vi line in the list) | CLIENT-GROUP-DISCOVERY-1 (done 2026-12-04) |
| Groups page | Create group modal, Delete group dialog, Settings tab (privacy, save, leave) | `GroupsPage` (`getCodedErrorMessage` -> `errorText` / `privacyErrorText` / `savePermissionErrorText` / `leaveErrorText`) | CLIENT-ERR-5 (done 2026-10-06) |
| Home Feed, Groups, Friends and Profile | the right rail's **Leaderboard card** (CLIENT-SESSION-71): a failed board read shows the coded copy from `errors:codes` for a code the server sent (`SESSION_GROUP_MEMBER_REQUIRED`), else `statistics:rail.error`, with a retry; "See all" opens the wider boards, whose errors are `statistics:board.error` with the same coded copy. A sport's result schema that fails to load is not shown: the boards open on Single. No new code. |
| Groups page | Statistics tab, Seasons segment, a season's Statistics and Leaderboard pills (CLIENT-SESSION-68): a coded refusal (`SESSION_GROUP_MEMBER_REQUIRED`, `SESSION_SPORT_REQUIRED`, …) is shown from `errors:codes`, else `statistics:group.seasons.statistics.error` / the board's `board.error`, with a retry; Build now shows `SESSION_RANKING_COOLDOWN` as the countdown and `SESSION_RANKING_IN_PROGRESS` and `SESSION_GROUP_ADMIN_REQUIRED` from `errors:codes` (no new code). |
| Groups page | Statistics tab, Seasons segment (the list, the create and edit form, a season's cancel): `SESSION_SEASON_NOT_FOUND` (404), `SESSION_SEASON_NAME_REQUIRED`, `SESSION_SEASON_DATES_INVALID`, `SESSION_SEASON_START_IN_PAST`, `SESSION_SEASON_TOO_LONG`, `SESSION_SEASON_TIMEZONE_MISSING` (400), `SESSION_SEASON_LIMIT`, `SESSION_SEASON_OVERLAP` (409, with the clashing season's dates: named in `seasonErrorText`), `SESSION_SEASON_NOT_EDITABLE`, `SESSION_SEASON_NOT_CANCELLABLE` (409), and, CLIENT-SESSION-67, `SESSION_SEASON_LINKS_NOT_ALLOWED` and `SESSION_SEASON_NOT_FINALISABLE` (409) and `SESSION_SEASON_SESSION_INVALID` (400, by its `reason`: `statistics:group.seasons.errors.sessionInvalid.<reason>`, in `seasonErrorText`) after a Remove, an Add or a finalise, all from `errors:codes`, else `statistics:group.seasons.form.saveError` under the form or `statistics:group.seasons.cancelDialog.error` after a cancel; the group feed's season entries (`GROUP_SEASON_*`) read from `enums:systemEntries` with their dates formatted | `SeasonsSegment` (`seasonErrorText`, `getCodedErrorMessage`), `SeasonDetail` (Remove and finalise dialogs), `useSessionSeasonAreaData` (the session footer's season area), `systemEntryText` | CLIENT-SESSION-43, CLIENT-SESSION-67 (done 2026-12-02) |
| Groups page | Create group modal (country and region) and Settings tab, General, Location (the pair's Save): `GROUP_GEO_REQUIRED` (400, the owner's profile has no country and region), `GROUP_GEO_INCOMPLETE` (400, only one of the two sent), `COUNTRY_UNKNOWN` and `REGION_UNKNOWN` (400, a wrong pair), all from `errors:codes`, else `groups:settings.geo.saveError` under the Location Save or `groups:createGroup.error` in the modal | `GroupsPage` (`getCodedErrorMessage` -> `errorText` / `saveGeoErrorText`), `GroupGeoSection` | CLIENT-GROUP-GEO-1 (done 2026-12-02) |
| Groups page | Settings tab, "Group fund" section (first enable, on/off switch, Change Treasurer) and the Fund tab: `GROUP_FUND_TREASURER_REQUIRED` (400), `GROUP_FUND_NOT_SET_UP` (409), `GROUP_ADMIN_REQUIRED`, `GROUP_MEMBER_REQUIRED`, `GROUP_NOT_FOUND`, `GROUP_MEMBER_NOT_FOUND`, all from `errors:codes`, else `groups:settings.fund.error` under the control (inside the dialog for the confirmations); a failed load shows its own en/vi line with a retry | `useGroupFundSetting` (`getCodedErrorMessage` -> `switchErrorText` / `changeErrorText`), `GroupFundSection`, `GroupFundTab` | CLIENT-GROUP-FUND-1 (done 2026-12-11) |
| Groups page, Fund tab: the creation dialogs (InFlow, request, contribution, expense), the confirmation of every step and the edit: `GROUP_FUND_ASSIGNEE_INVALID`, `GROUP_FUND_DEADLINE_IN_PAST`, `GROUP_FUND_MESSAGE_REQUIRED`, `GROUP_FUND_NOT_TREASURER`, `GROUP_FUND_TREASURER_INACTIVE`, `GROUP_FUND_TASK_STATE_CHANGED`, `GROUP_FUND_TASK_EDIT_NOT_ALLOWED`, `GROUP_FUND_TASK_ACTION_FORBIDDEN`, `GROUP_FUND_TASK_FORBIDDEN`, `GROUP_FUND_TASK_NOT_FOUND`, `GROUP_FUND_NOT_ENABLED`, `GROUP_FUND_REMIND_NOT_ALLOWED`, `GROUP_FUND_FILTER_INVALID`, all from `errors:codes`, shown inside the dialog | `getCodedErrorMessage` in `GroupFundTab` | CLIENT-GROUP-FUND-2 |
| Groups page | Settings tab, Leave Group dialog (and, when a client removal exists, the Members tab removal): `GROUP_FUND_TREASURER_CANNOT_LEAVE`, `GROUP_FUND_MEMBER_HAS_OPEN_TASKS` (409, CLIENT-GROUP-FUND-3); `GROUP_FUND_TREASURER_CANNOT_BE_REMOVED` has copy but no consumer yet (no member-removal UI) | `GroupsPage` (`getCodedErrorMessage` -> `leaveErrorText`) | `errors:codes.*` en/vi; `groupErrorCodes.test.ts`, e2e `group-errors.spec.ts` |
| Groups page | Settings tab: a rules/schedule field whose save (on blur) failed, shown under that field | `useSettingsUnsavedGuard` (`infoFieldError`, `getCodedErrorMessage`), `GroupSettingsTab` | CLIENT-GROUP-SESSION-4 (done 2026-11-20) |
| Groups page | Settings tab, Sessions section: turn regular sessions on or off, switch the recurrence mode, delete a configuration. Their coded failures (`SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_GROUP_MEMBER_REQUIRED`, `SESSION_RECURRENCE_NOT_FOUND`, `GROUP_NOT_FOUND`) show under the switch or the list; the form's own codes `SESSION_RECURRENCE_DAY_LIMIT` (`{limit}`), `SESSION_RECURRENCE_DAY_INVALID`, `SESSION_RECURRENCE_START_REQUIRED` and `GROUP_RECURRENCE_LOCATION_SPORT_MISMATCH` have their en and vi copy here and are reached by CLIENT-GROUP-SESSION-5 | `useGroupSessionsConfigData` (`getCodedErrorMessage` -> `updateErrorText` / `deleteErrorText`), `GroupSessionsConfigSection` | CLIENT-GROUP-SESSION-4 (done 2026-11-20) |
| Groups page | Settings tab, Statistics and leaderboard section: turn the group's statistics switch on or off (after a confirmation). A coded failure shows under the switch: `SESSION_GROUP_STATISTICS_NOT_AVAILABLE` (the group's sport has statistics off; en and vi copy added by CLIENT-SESSION-60) or `SESSION_GROUP_ADMIN_REQUIRED`, `SESSION_GROUP_MEMBER_REQUIRED`, `GROUP_NOT_FOUND`; anything else the static line "Could not change the setting". The two new group system posts `GROUP_STATISTICS_ON` and `GROUP_STATISTICS_OFF` read from `enums:systemEntries` in en and vi | `useGroupStatisticsSetting` (`getCodedErrorMessage` -> `errorText`), `GroupStatisticsSection` | CLIENT-SESSION-60 (done 2026-11-29) |
| Groups page | Settings tab, Statistics and leaderboard section, the leaderboard reset row (CLIENT-SESSION-82, SESSION-105): `PUT /api/sessions/group/{id}/stats-reset` fails inline under the row with the coded text of `SESSION_GROUP_RESET_DATE_INVALID` (400, future or before the group was created), `SESSION_GROUP_RESET_IN_PROGRESS` (409), `SESSION_GROUP_STATISTICS_OFF` / `_NOT_AVAILABLE` (409), `SESSION_SEASON_TIMEZONE_MISSING` (409) or `SESSION_GROUP_ADMIN_REQUIRED` (403), and a static line for any other failure; the server `message` is never shown | `useUpdateGroupStatsReset` / `useGroupStatsResetSetting` | CLIENT-SESSION-82 |
| Groups page | Settings tab, Sessions section, the recurrence form (Add and Edit): a refused save shows inside the form: `SESSION_RECURRENCE_DAY_LIMIT` (`{limit}`), `SESSION_RECURRENCE_DAY_INVALID`, `SESSION_RECURRENCE_START_REQUIRED`, `GROUP_RECURRENCE_LOCATION_SPORT_MISMATCH`, `SESSION_RECURRENCE_NOT_FOUND`, `SESSION_GROUP_ADMIN_REQUIRED`; anything else the generic "Couldn't save this configuration" line. The form's own copy (`groups:settings.sessions.form.*`: titles, intro, the day label, the missing-information warning and its field names, the two saved texts by the generation switch, the leave confirmation) is en and vi; the shared fields reuse the session form's keys | `useRecurrenceFormData` (`getCodedErrorMessage` -> `saveErrorText`), `RecurrenceConfigModal` | CLIENT-GROUP-SESSION-5 (done 2026-11-20) |
| Groups page | Group feed: the six system entries `GROUP_SESSION_RECURRENCE_ADDED` / `_UPDATED` / `_DELETED`, `GROUP_SESSION_GENERATION_ON` / `_OFF`, `GROUP_SESSION_MODE_CHANGED` (the mode as a word, the day as a weekday or an ordinal, en and vi; a missing param keeps the stored English text) | `systemEntryText` (`enums:systemEntries`), `recurrenceDay` | CLIENT-GROUP-SESSION-4 (done 2026-11-20) |
| Groups page | Join-request and invitation list actions (accept, decline, approve, reject, cancel) | `useGroupMembersTabData`, `useGroupInvitationsData` (`onActionError` -> `GroupActionErrorDialog`) | CLIENT-ERR-5 (done 2026-10-06) |
| Home Feed, Groups page, Profile Posts tab | Comments modal: post or thread that is gone / hidden (`POST_NOT_FOUND`, `POST_FORBIDDEN`), and the same codes on like, comment and delete | `usePostErrorGuard` + `reportPostMutationError` -> `PostActionErrorDialog` (app-wide pop-up in `AppShell`; the modal never opens for a load failure) | CLIENT-ERR-6 (done 2026-10-06) |
| Home Feed, Groups page, Profile Posts tab | Delete post (`POST_DELETE_FORBIDDEN`); comment delete/like, reply, post like/unlike conflicts (`COMMENT_NOT_FOUND`, `COMMENT_PARENT_NOT_FOUND`, `*_ALREADY_LIKED`, `*_NOT_LIKED`) | `useDeletePost`, `useLikePost`, `useUnlikePost`, `useCreateComment`, `useDeleteComment`, `useLikeComment`, `useUnlikeComment` (silent: the refetch shows the truth) | CLIENT-ERR-6 (done 2026-10-06) |
| Home Feed, Groups page, Profile Posts tab | Create-post form (`POST_GROUP_MEMBER_REQUIRED`, `POST_BROADCAST_*`, and, CLIENT-MEDIA-4, `POST_CONTENT_REQUIRED`, `POST_MEDIA_LIMIT`, `POST_MEDIA_NOT_ALLOWED`, `POST_CHANGED_RETRY`) and the update-broadcast dialog (`POST_EDIT_FORBIDDEN`); each picture of the composer shows its own upload code (`MEDIA_*`, `MEDIA_UPLOAD_FAILED`) through `errors:codes` | `CreatePostForm.errorText`, `UpdateBroadcastConfirmDialog.errorText` (via `getCodedErrorMessage`), `PostPictureSlot` | CLIENT-ERR-6 (done 2026-10-06), CLIENT-MEDIA-4 (done 2026-12-25) |
| Home Feed (composer chips) | Location and Tag sport chips, the feed's location chip | no server error is shown by them (FEED-13, FEED-16): their labels, hints and options are en/vi in `common.json` (`communityPicker`, `postSportPicker`); a refused post (`POST_SPORT_PROFILE_REQUIRED`, `POST_TARGET_NOT_ALLOWED`) shows through the composer's existing coded error line |
| Every screen that shows a user name | The user info card a name opens (FRIEND-4): Add friend, Cancel request, Accept, Decline. A stale state (`ALREADY_FRIENDS`, `FRIEND_REQUEST_ALREADY_PENDING`, `FRIEND_REQUEST_NOT_FOUND`) says nothing and the refetch shows the true state; any other failure uses the usual toast (`reportFriendMutationError`, CLIENT-ERR-9). The card's own load failure is client copy (`sharedComponents:userCard.loadError`), never the server's text; a deactivated user's card still offers Add friend and the refusal comes back as the usual toast | `UserInfoCardContainer`, `friendErrors`, `useSendFriendRequest` and the three other friend hooks | FRIEND-4 |
| Every page with a session card or the session detail modal | Join, leave, cancel, update, approve, reject, session like and session comment failures (`SESSION_NOT_FOUND`, `SESSION_FORBIDDEN`, `SESSION_GROUP_*_REQUIRED`, `SESSION_CREATOR_REQUIRED`, `SESSION_CANCELLED`, `SESSION_NOT_CANCELLABLE`, `SESSION_CANCEL_HAS_PARTICIPANTS` (CLIENT-SESSION-87: shown on the cancel line inside the modal, not in the dialog), `SESSION_NOT_PREPARING`, `SESSION_NOT_PARTICIPANT`, `SESSION_LEAVE_TOO_LATE` (CLIENT-GL-51, SESSION-65), `SESSION_JOIN_REQUEST_NOT_FOUND`) | `reportSessionMutationError` / `reportSessionDialogError` -> `useSessionErrorDialog` (app-wide dialog in `AppShell`); a dismissed 403 closes the modal via `useSessionErrorGuard` | CLIENT-ERR-7 (done 2026-10-07) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | Session detail load failure (`SESSION_NOT_FOUND`, `SESSION_FORBIDDEN`) | `SessionDetailModal.loadError` -> `ResourceUnavailable` (`unavailable` / `forbidden`) with a Close action | CLIENT-ERR-7 (done 2026-10-07) |
| Matches, Home Feed, Groups, Friends, Profile | Create-session form (`SESSION_SPORT_REQUIRED`, `SESSION_LOCATION_SPORT_MISMATCH`, `SESSION_FEE_AMOUNT_REQUIRED`) | `CreateSessionModal.errorText` (via `getCodedErrorMessage`) | CLIENT-ERR-7 (done 2026-10-07) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | Create form and the detail modal's per-section save (`SESSION_GENDER_SLOTS_EXCEED_OPEN` inline in the section being edited; `SESSION_NOT_PREPARING` through the session error dialog, text now "can no longer be edited") | `CreateSessionModal.errorText`, `SessionDetailModal.updateSessionErrorText` -> `SessionDetailSections` (via `getCodedErrorMessage`) | CLIENT-SESSION-34 (done 2026-11-11) |
| Groups (Posts tab), Session detail | Create form in group mode (`SESSION_GROUP_MEMBER_REQUIRED` through the session error dialog; `SESSION_AUDIENCE_REQUIRED` and `SESSION_AUDIENCE_NOT_MEMBER {count}` inline) and the group-session cancel (`SESSION_NOT_CANCELLABLE` through the session error dialog; a failed cancel inline, `detail.cancelSessionError`) | `CreateSessionModal.errorText`, `SessionDetailModal` cancel line, the app-wide session error dialog | CLIENT-GROUP-SESSION-1 (done 2026-11-19) |
| Groups (Sessions tab, Posts shortcut) | The four group list calls (`/today`, `/later`, `/history/dates`, `/history`): a failed load shows the tab's own line `sessionsTab.error` / `sessionsTab.history.dateError` (en and vi) with a retry, never the server's text; a non-member is refused with `SESSION_GROUP_MEMBER_REQUIRED` but cannot reach the tab (it is gated on membership); the `status` and `viewerZoneId` validation errors are un-coded and the client never sends them | `GroupSessionsTabView`, `GroupHistoryDateSessions`, `GroupSessionShortcut` | CLIENT-GROUP-SESSION-2 (done 2026-11-20) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | "Mark it scheduled" (`SESSION_NOT_READY` inline in the confirmation popup; `SESSION_NOT_PREPARING` through the session error dialog) | `useScheduleSession` (`reportSessionDialogError`), `SessionReadinessDialog.errorText` | CLIENT-SESSION-34 (done 2026-11-11) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | Share dialog of the session detail (CLIENT-SESSION-49): a 404 `SESSION_NOT_FOUND` or a 403 `SESSION_SHARE_NOT_ALLOWED` (a private session; CLIENT-GROUP-SESSION-3: a group session is shareable, a non-member's 403 `SESSION_GROUP_MEMBER_REQUIRED` already has its text) through the session error dialog, a failed member load shows the dialog's own line (`session:detail.share.membersError`, en and vi), whose "Got it" also closes the Share dialog; any other failure is the dialog's own generic line (`session:detail.share.error`) | `useShareSession` (`reportSessionDialogError`), `useSessionDetailModalData.share` (`useCloseOnSessionErrorDismissal`), `ShareSessionDialog` | CLIENT-SESSION-49 (done 2026-11-18) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | The public / private switch (CLIENT-SESSION-52): the create form footer and the Who editor show only their own copy (hint, warning); a stranger who opens, joins or lists the players of a private session gets `403 SESSION_FORBIDDEN`, shown by the session error dialog ("Got it" closes the session modal, CLIENT-ERR-7); the Who save failure keeps its generic line; the thread entry for a change is `SESSION_VISIBILITY_CHANGED` (en/vi, `fieldChangeEntry.ts`) | `SessionVisibilitySwitch`, `useSessionDetailModalData` (`reportSessionDialogError`), `systemEntryText` | CLIENT-SESSION-52 (done 2026-11-18) |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | Session detail Result section and record dialog (CLIENT-GL-38): a refused record comes back `REJECTED` with `SESSION_RECORD_INVALID`, `_TOO_LARGE`, `_PLAYER_NOT_JOINED`, `_PLAYER_NOT_MEMBER` (SESSION-94, group sessions) or `_LIMIT_REACHED` (shown under that row in the dialog, client copy from `errors:codes`, `{{maxRecords}}` interpolated); a refused request shows `SESSION_RECORD_WINDOW_CLOSED`, `_NOT_LOGGABLE` or `_NOT_ALLOWED` (or `_INVALID` / `_TOO_LARGE` for a malformed or oversized request) as a line in the dialog; a 403 on the list hides the section | `useApplyRecordChanges` (`meta.errorDisplay: 'inline'`), `SessionResultDialog` | CLIENT-GL-38 |
| Matches, Home Feed, Groups, Friends, Profile, notification bell | Session detail ranked games (CLIENT-SESSION-54, SESSION-88): the confirm dialog of a ranked game (`useVerifyRecord`, `meta.errorDisplay: 'inline'`) shows `SESSION_RECORD_VERIFY_NOT_A_PLAYER`, `_NOT_PROPOSED`, `_WINDOW_CLOSED`, `_NOT_ALLOWED` as a line under the text (client copy from `errors:codes`, a fallback `result.ranking.confirmError`); the propose dialog (`useRequestRanking`, inline) shows `SESSION_RECORD_RANKING_PROPOSER_NOT_A_PLAYER`, `_PLAYERS_CHANGED`, `_ALREADY_REQUESTED`, `_NOT_RANKABLE`, `_NOT_AVAILABLE`, `_PROPOSER_NOT_JOINED` under the score (fallback `result.ranking.propose.error`); the record dialog shows a REJECTED row's `SESSION_RECORD_NORMAL_NOT_ALLOWED`, `_RANKED_PLAYERS_ONLY`, `_RANKING_NOT_RANKABLE` under that row. The mirrored enum `RankingStatus` (I18N-5) is drawn through `result.ranking.{prepared,proposed,verified}` and `result.dialog.rankedChip.*`; the notification type `session.record.verification_requested` has `enums:notifications.sessionRecordVerificationRequested` | `useVerifyRecord`, `useRequestRanking`, `useApplyRecordChanges`, `ConfirmRankedDialog`, `ProposeRankedDialog`, `SessionResultDialog` | CLIENT-SESSION-54 |
| Profile | Statistics tab (CLIENT-SESSION-41, SESSION-73): a failed `GET /api/stats/me` shows a line with a retry (the coded text of `SPORT_NOT_FOUND` from `errors:codes` when the code is known, else `statistics:error`); a failed `GET /api/stats/me/games` shows `statistics:history.error` with a retry; a failed next page keeps the rows and shows `statistics:loadMoreError`. The mirrored game `outcome` (`WIN`, `LOSS`, `DRAW`, I18N-5) is drawn through `statistics:outcome.*`, the place `scope` (`REGION`, `COUNTRY`) is resolved to names from `/api/reference`, and the column labels come from `session:result.scoreboard.columns.*` (the catalog mirror) | `useMyStatistics`, `useMyGames`, `StatisticsTab` | CLIENT-SESSION-41 |
| Groups | Statistics tab (CLIENT-SESSION-65, SESSION-73): a failed `GET /api/sessions/group/{id}/stats` or `/stats/members/{userId}` shows the coded text of `SESSION_GROUP_MEMBER_REQUIRED` (403) from `errors:codes`, else `statistics:error`, with a retry; `SESSION_SPORT_REQUIRED` (400) is shown as the tab's own `statistics:group.noSport` line because the shared code copy talks about a session; a failed next page keeps the rows and shows `statistics:loadMoreError`. |
| Groups | Statistics tab, a member's Head-to-head section (CLIENT-SESSION-56, SESSION-76), in the group's and a season's member detail: a failed `GET .../h2h/members/{userId}/opponents` shows the coded text from `errors:codes` for a code the client has copy for (`SESSION_GROUP_MEMBER_REQUIRED`, `SESSION_SEASON_NOT_FOUND`, `SPORT_NOT_FOUND`), else `statistics:h2h.error`, with a retry; a failed pairs read shows it inside the "With a partner" part (`statistics:h2h.partner.error`) and keeps the opponents; a failed later page keeps what is loaded and shows `statistics:h2h.opponents.restError` or `h2h.partner.restError` with a retry. An empty answer (no games, statistics off) is not an error: `statistics:h2h.empty`. |
| Groups / Profile | Leaderboards (CLIENT-SESSION-42, SESSION-54): a failed board read shows the coded text of `SESSION_GROUP_MEMBER_REQUIRED` (403) or `SPORT_NOT_FOUND` (404) from `errors:codes`, else `statistics:board.error`, with a retry; a failed next page keeps the rows (`statistics:loadMoreError`). **Build now**: `SESSION_RANKING_COOLDOWN` (429, shown as the countdown "Available again in {{time}}", not as an error; `errors:codes` has its copy with `{{retryAfterSeconds}}`), `SESSION_RANKING_IN_PROGRESS` and `SESSION_GROUP_STATISTICS_OFF` (409) and `SESSION_GROUP_ADMIN_REQUIRED` (403) as coded text under the button, else `statistics:board.buildError`. A board never built (null `rankedAt`) is "No board yet", not an error. |
| Groups | Settings tab, stats list and ranking rules (CLIENT-SESSION-62 and 66, SESSION-84 and 54): a failed save of the list shows its coded text under the list: `SESSION_GROUP_STAT_IN_USE` (409, the stat and the board kind from `errorParams`, `groups:settings.statsList.errors.inUse`), `SESSION_GROUP_STATS_CONFIG_INVALID` (400, one text per `reason`: `STAT_UNKNOWN`, `STAT_DISABLED_BY_SPORT`, `STAT_NOT_CONFIGURABLE`, `WHEN_INVALID`, `COMBINE_INVALID`, `COLUMNS_INVALID`, else the generic one), `SESSION_GROUP_STATISTICS_NOT_AVAILABLE` and the existing codes from `errors:codes`, else `groups:settings.statsList.errors.generic`. A failed save or removal of a ranking rule: `SESSION_RANKING_SORT_INVALID` / `SESSION_RANKING_REQUIRE_INVALID` (400, `reason` `STAT_NOT_COLLECTED` or `STAT_NOT_FOR_KIND` with the stat, `groups:settings.ranking.errors.*`), `SESSION_RANKING_KIND_INVALID`, `SESSION_GROUP_ADMIN_REQUIRED`, else `groups:settings.ranking.error`. The two parts fail independently (one mutation instance each). The system post `GROUP_STATS_CONFIG_CHANGED` has its text in `enums`. A rule that cannot be read (the sport's `require`) is not an error: the popup says "the sport's rule". The unsaved-changes dialog (`groups:unsaved.*`, now Discard and Check unsaved changes) no longer saves, so it shows no save error. |
| Account Settings (A28: the register page is Keycloak's, its location check is A32's) | Rejected country or region (`COUNTRY_UNKNOWN`, `REGION_UNKNOWN`, `REGION_COUNTRY_REQUIRED`, and `COUNTRY_NOT_FOUND` on the regions list) | `useGeoLocaleFieldsData.applyServerErrorCode` -> `GeoLocaleLocationHint.serverGeoCode` (the banner skips these codes) | CLIENT-ERR-8 (done 2026-10-07) |
| Create-session modal, Discover filter, session completion | Favorite / unfavorite a location (`LOCATION_ALREADY_FAVORITED`, `LOCATION_NOT_FAVORITED` silent; `LOCATION_NOT_FOUND`, `LOCATION_SPORT_PROFILE_REQUIRED` toast) | `reportLocationMutationError` | CLIENT-ERR-8 (done 2026-10-07) |
| Location picker (create session, discover, completion) | Resolve Maps URL (`LOCATION_MAPS_URL_INVALID`, `LOCATION_MAPS_URL_UNSUPPORTED`) and create location | `LocationPicker.resolveErrorText` / `saveErrorText` (via `getCodedErrorMessage`) | CLIENT-ERR-8 (done 2026-10-07) |
| Notification bell | Mark read / mark all read (`NOTIFICATION_NOT_FOUND`, `NOTIFICATION_FORBIDDEN`; silent, refetches) | `refetchWhenNotificationGone` | CLIENT-ERR-8 (done 2026-10-07) |
| Notification bell | "Clear read" (`DELETE /api/notifications/read`, NTF-8): silent like the two above, no error code of its own; a failure restores the list and the list is refetched on settle. The host's reason on a declined request is user content shown as written | `useClearReadNotifications` | CLIENT-NOTIF-7 (done 2026-11-18) |
| Direct and group chat panels | Open, history, send, edit, delete failures from the Go chat service (status only, no code; its English `message` is never shown) | `chatErrors.ts` classifies by category, `ChatNotices` shows `errors:chat.*` | CLIENT-ERR-9 (done 2026-10-08) |
| Friends page | Send / accept / decline / cancel friend request (`ALREADY_FRIENDS`, `FRIEND_REQUEST_ALREADY_PENDING`, `FRIEND_REQUEST_NOT_FOUND` silent; others toast) | `reportFriendMutationError` | CLIENT-ERR-9 (done 2026-10-08) |
| Admin | Sport fields editor | `useUpdateSport` | CLIENT-ERR-1 (shared classifier only; no vi copy) |
| Admin | Sport attribute-schema editor | `useReplaceSportAttributeSchema` | CLIENT-ERR-1 (shared classifier only; no vi copy) |
| Admin | Session attribute-schema editor | `useReplaceSessionAttributeSchema` | CLIENT-ERR-1 (shared classifier only; no vi copy) |
| Admin | Record (result) schema editor (SPORT-18): the server text of a refused save (`SPORT_RESULT_SCHEMA_INVALID`, `maxRecords` out of range) shown verbatim; the editor hint about a document the app cannot read is fixed English | `useReplaceResultSchema` | SPORT-18 (admin screens are English-only, CLIENT-I18N-6) |
| Admin | Import sessions page (CLIENT-ADMIN-IMPORT-1): the preview and the apply of SESSION-70. Its refusals (`SESSION_IMPORT_INVALID` by `reason`, `SESSION_IMPORT_UNRESOLVED_NAMES`, `SESSION_IMPORT_HOST_NOT_MEMBER`, `SESSION_IMPORT_ALIAS_NOT_MEMBER`, `SESSION_IMPORT_NOT_FINISHED`, `GROUP_NOT_FOUND`, `SESSION_LOCATION_SPORT_MISMATCH`, `SESSION_SPORT_REQUIRED`, a 403, no connection) each show a fixed English message of the page's own (`importErrors.ts`), never the server text; no vi copy | `useImportPreview`, `useImportApply` | CLIENT-ADMIN-IMPORT-1 (admin screens are English-only, CLIENT-I18N-6) |

**CLIENT-ERR-1 (2026-10-04):** all 11 hooks above now read their error through the shared classifier
(`shared/lib/apiError.ts`, `getErrorMessage`) with the same return shape. A 400/409 (and a login 401)
still shows the server text verbatim; a 403, 404, 5xx or offline failure now shows the localized
`errors:category.*` copy instead of English server prose (so the vi UI no longer shows English for
those). The three admin hooks keep the server text or their fixed English fallback (no vi copy). The
"Phase C ticket" column is where each row's per-code copy lands.

**CLIENT-ERR-2 (2026-10-05):** the `/login` and `/register` rows are done. `errors:codes` now holds en + vi copy for `EMAIL_ALREADY_REGISTERED`, `INVALID_CREDENTIALS`, `ACCOUNT_DEACTIVATED` and the shared C12 code `VALIDATION_FAILED`. `useLogin` shows the `INVALID_CREDENTIALS` line for a 401 and for a 400 `VALIDATION_FAILED` (the login API should not describe the input). `useRegister` also returns `errorCode` and `errorFields`; the register banner adds a "Sign in instead" link for a duplicate email and "Check: <field labels>" for a validation failure. Because `VALIDATION_FAILED` copy is global, every other form whose 400 is a bean-validation failure now shows the localized generic line instead of English "Validation failed" (nothing is lost: that text carried no field detail). Errors with their own codes and prose are untouched.

**A10 (2026-10-09, auth):** backend-authored email copy is now localised for the password-reset email only: `email/reset-password_{en,vi}.properties` in `auth-impl`, language = the user's `UserPreference.language` (active), else their country's `default_language_code`, else `en`, limited to languages that have a bundle. The verification and welcome emails are still English (auth A13). Adding a language to `languages` does not make it usable for email until its bundle exists; unsupported ones fall back to `en`.


**CLIENT-ERR-3 (2026-10-05):** the account-settings, edit-profile and friends rows are done. `errors:codes` gains en + vi copy for all 17 U21 codes; range errors interpolate `{min}`/`{max}`. Account Settings keeps its single alert banner (no per-field slots, user decision), the friend toasts now show localized copy instead of English server text, and the unfriend dialog shows the coded `NOT_FRIENDS` line. `CURRENT_PASSWORD_INCORRECT` has copy but no screen (client **ACCOUNT-3**).

**CLIENT-ERR-4 (2026-10-05):** the sport rows are done. `errors:codes` gains en + vi copy for the 7 A25 codes; the two attribute-size codes carry the generic line (no `4KB` shown). The add-sport flow, reactivate nudge and status-confirm dialog take a code-specific `errorText` (new `getCodedErrorMessage`), falling back to their existing static lines for uncoded errors.

Home Feed, Friends (aside from the invite modal), Sessions/Matches, and Notifications don't
currently surface a raw server message anywhere. **Whoever picks up `CLIENT-I18N-3`/`4`/`5` (or any
later translation ticket): if the form you're translating shows a server error verbatim, add its row
here** rather than just noting it locally in that ticket (per I18N-10) — this table is the census
I18N-4 needs the moment it's scoped for real, and it only stays trustworthy if every ticket updates
it, not just states the fact once and forgets it.

### I18N-5 · Client-mirrored backend enums are also translatable surface
**Date added:** 2026-08-24
**Status:** `CANDIDATE` (2026-09-25 — sized into client CLIENT-I18N-2, item 4; 2026-09-29 — split out
into its own ticket, client **CLIENT-I18N-5**, at CLIENT-I18N-2's pickup; still unbuilt)
**Source:** the `/workon` skill's "client-visible enum or event type check" — the client hand-mirrors
~15 backend enums into display text (e.g. `getNotificationText`, post/comment type rendering)

These display strings (notification text, post/comment type labels, session status labels, etc.)
are currently hardcoded English in the client, generated from backend enum values. They're a
meaningful chunk of the eventual translation-bundle surface, distinct from generic static UI copy
(buttons, nav labels) — worth accounting for in scope/sizing when i18n is estimated, not discovered
partway through.

### I18N-6 · Library choice is constrained by the actual client stack
**Date added:** 2026-08-24
**Status:** `CONFIRMED` (2026-09-25 — `i18next` + `react-i18next`, per CLIENT-I18N-1)
**Source:** `client/CLAUDE.md` (Vite + React 18 + TS, not Next.js)

Some popular React i18n solutions (e.g. `next-intl`) are Next.js-specific and don't fit this stack.
A Vite-compatible option (e.g. `react-i18next`, FormatJS/`react-intl`) is the natural fit — not a
final decision, just a constraint to check against whatever gets proposed, per `client/CLAUDE.md`'s
"no second styling system / test runner / icon set" spirit applied to i18n libraries too.

### I18N-7 · The phased rollout leaves visible English seams by design
**Date added:** 2026-09-25
**Status:** `CONFIRMED`
**Source:** `/feature` session "Language, country and zone" (`documentation/md/REFERENCE_DATA_DESIGN.md` § 9)

The first pass translates only the sign-up form, `EditProfileModal` and the new geo/locale fields. Until
**CLIENT-I18N-2** lands, a user who picks Vietnamese sees an English `LoginForm`, shell and feature pages next to
Vietnamese sign-up copy, and server messages shown verbatim (I18N-4) stay English. This is a knowingly accepted
seam, not a bug — do not "fix" it by widening a ticket beyond its scope.

### I18N-8 · Country/region names use two mechanisms
**Date added:** 2026-09-25
**Status:** `CONFIRMED`
**Source:** same session

Country names are localized on the client with `Intl.DisplayNames({ type: 'region' })` from the ISO code, so no
per-language country data is stored or translated. Regions have no such browser API, so the `regions` table carries
`native_name` and the client shows it when the UI locale is `vi`. Adding a locale beyond `en`/`vi` therefore needs
region names for that locale (a column or a translations table) in addition to a bundle and a `languages` row.

### I18N-9 · Tests stay pinned to English
**Date added:** 2026-09-25
**Status:** `CONFIRMED`
**Source:** CLIENT-I18N-1 (answers V1 `I18N-1` question 5)

Vitest/RTL assertions match many literal English strings. The test setup initialises i18n with `en` so existing tests keep
passing; new tests that exercise Vietnamese select it explicitly and prefer roles/labels over raw text. A small "no missing
keys between `en` and `vi`" test guards bundle drift.

### I18N-10 · Translating a form is not just its static JSX strings — validation and error paths need their own check
**Date added:** 2026-09-29
**Status:** `CONFIRMED`
**Source:** found twice independently — `RegisterForm` (fixed at CLIENT-REF-2 pickup) and, missed
the *second* time, `LoginForm` (translated at CLIENT-I18N-2 step 1, 2026-09-29; the native-validation
gap below was caught by the user in review of that same PR and fixed as a same-branch follow-up
commit, not a separate ticket)

Two failure modes a plain "swap hardcoded strings for `t()`" pass does not catch, because neither
one is a string literal sitting in the component's own JSX:

1. **Native HTML5 constraint validation renders in the browser's own language, never the app's
   locale.** Any `<input required>` / `type="email"` with `noValidate` unset triggers the browser's
   own "Please fill out this field" / "Please enter an email address" popup on submit — that text
   comes from the browser's UI language setting, completely bypassing `i18next`. Switching the app
   to Vietnamese does nothing to it. Fix (established pattern, both `RegisterForm` and `LoginForm`
   now use it): `noValidate` on the `<form>`, a local `hasAttemptedSubmit` flag set on a failed
   submit, translated inline error text next to each label computed from current state, and
   `aria-required="true"` replacing the native `required` attribute for the same a11y signal.
2. **Server-response error messages are deliberately left untranslated (I18N-4, still `CANDIDATE`
   — no decision made yet on *how* to eventually fix it).** This is a real, accepted gap, not an
   oversight — but a translation ticket must say so *explicitly* every time it touches a form with
   one, not silently inherit the assumption. Stating it is the whole point: it keeps I18N-4 a
   single, trackable "not yet done," instead of N separate silent gaps nobody can find later.

**Checklist for every future translation ticket** (`CLIENT-I18N-3`/`4`/`5` and anything after them)
touching a form: for each one, explicitly check (a) does it use native `required`/constraint
validation, and if so convert it to the pattern above; (b) does it render a server error message
verbatim, and if so say so in the ticket's summary as a deliberate, known I18N-4 gap **and add its
row to I18N-4's own census table above** — don't just leave it unstated, and don't just leave it
stated locally in one ticket's own doc either. Don't assume "I translated the visible strings" is
the whole job.
