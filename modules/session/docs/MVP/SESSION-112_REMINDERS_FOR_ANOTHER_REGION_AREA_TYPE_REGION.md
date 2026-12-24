# SESSION-112 · Reminders for another region (area type REGION)

**Status:** `TODO`
**Type:** Enhancement · **Depends on:** SESSION-110 (the table and endpoints), SESSION-111 (the matcher); client pair CLIENT-SESSION-86
**Filed:** 2026-12-24, at the pickup of CLIENT-SESSION-85: the owner wanted a third place choice, "Other region", in the reminders dialog and deferred it ("drop other region for now").

A player can already remind for one venue (`LOCATION`) or for their own profile region (`PROFILE_REGION`, read from the profile at match time). Add a third area type, `REGION`: a reminder for any region the player picks, saved as a `regionId` (the reference domain's `regions.id`, the same id a venue's `regionId` and a profile's `regionId` hold). The dialog picks it with the post composer's community picker, regions only.

**What changes:** `ReminderAreaType.REGION`; a nullable `region_id` column on `session_reminders` (a new migration, no foreign key across domains, a check that `REGION` has it and the other two types do not); `CreateSessionReminderRequest.regionId` (required for `REGION`, absent otherwise, `locationId` absent) and `SessionReminderResponse.regionId`; the create check that the region exists and is active through the reference `-api` (a coded error, e.g. `SESSION_REMINDER_REGION_NOT_FOUND`); and one more branch in the matcher's grouped query: a `REGION` reminder matches a session whose venue `regionId` equals its `regionId`, with no profile read (a venue with no region never matches, as for `PROFILE_REGION`). The 10-reminder cap, the prune job, the host and deactivated-account rules and the time modes are unchanged.

**Out of scope:** a country-only reminder (a country would need venue to country matching); editing a reminder.

**Tests:** extend `SessionReminderIntegrationTest` (create and validation, the cap counts it) and `SessionReminderMatchIntegrationTest` (a `REGION` reminder matches a venue in that region and not another, nor a venue with no region), the matcher spec, and a mutation check per rule. Account lifecycle: unchanged (the caller gate of SESSION-110). Release notes: a Changes line, the migration under Applied automatically, and a Rollback line (the previous server ignores the new column).
