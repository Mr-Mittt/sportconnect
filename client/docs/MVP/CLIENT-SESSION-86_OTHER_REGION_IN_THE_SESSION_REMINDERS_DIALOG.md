# CLIENT-SESSION-86 · "Other region" in the session reminders dialog

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** SESSION-112 (the `REGION` area type), CLIENT-SESSION-85 (the dialog)
**Filed:** 2026-12-24, at the pickup of CLIENT-SESSION-85: the owner deferred the third place choice.

Add a third place radio, "Other region", to the add form of the reminders dialog, with a dropdown that reuses the post composer's `CommunityPicker` (regions only; a country-only pick is not allowed). The form sends `areaType: 'REGION'` and `regionId`. The list row and the Detail view name the region (resolved from the reference data), and `REGION` is added to the client's mirror of `ReminderAreaType` with its en and vi label (I18N-5), plus the new error code's `errors:codes` copy. Vitest for the form rule (the radio needs a region), the row text and the mirror; extend the e2e flow and the MSW handler; I18N-4 census row updated.

**Out of scope:** any change to the other two radios; a country-only reminder.
