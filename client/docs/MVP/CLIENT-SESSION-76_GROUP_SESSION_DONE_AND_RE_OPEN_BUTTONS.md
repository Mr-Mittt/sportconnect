# CLIENT-SESSION-76 · Group session: Done and Re-open buttons for the owner and admins

**Status:** `TODO`
**Type:** New Feature (client pair of session SESSION-99)
**Depends on:** SESSION-99 (session backlog, `modules/session/docs/BACKLOG_MVP.md`): the contract does not exist until it ships. **Release with:** SESSION-99.
**Filed:** 2026-12-09, with SESSION-99 (`/ticket`, owner request): the owner of a group marks a session Done so its statistics count now and its records lock, and can re-open it to change a record after the 24-hour guard.

## What it does

In the group session detail, a group owner or admin sees **Done** while the session is open and **Re-open** once it is Done. A confirmation dialog says what happens (Done: the statistics are counted now and records can no longer be changed; Re-open: the counted statistics are taken back and records can be changed again until Done is pressed). A member sees neither button, only the state ("Done" or "Open") and, when Done, the Result section is read-only (its Update button is disabled with the reason, as after the 24-hour window).

**Hidden for a sport with statistics off (owner, 2026-12-09):** no Done and no Re-open button, no state label, and the Result section behaves as today.

Only for a `COMPLETED` group session; standalone sessions never show them. The state and the "sport has statistics on" flag come from the session response (SESSION-99); the client never infers them. After either action the session and its Result section are refetched.

**Copy and errors (en and vi in this ticket).** Button and dialog text, the state label, and the new system comments in the session thread ("{name} marked the session Done", "{name} re-opened the session"; new `SystemCode` values, client-mirrored enum, I18N-5) and the coded errors of SESSION-99 under `errors:codes` (not a sport with statistics, not completed, already Done, nothing to re-open, count in progress, not an owner or admin). Add the rows to the I18N-4 census in `documentation/md/I18N_READINESS.md`.

**Out of scope:** standalone sessions; notifications; any statistics display change.

**Tests:** Vitest for the buttons by role and state (owner, admin, member; open, Done, re-opened; statistics off hides both), the dialogs and the error copy in en and vi; MSW handlers for both calls; one `e2e` flow (Done locks the Result section, Re-open unlocks it); no visual baseline expected unless a baselined state changes (add it to the open `BASELINE-UPDATE-<n>` ticket then).
