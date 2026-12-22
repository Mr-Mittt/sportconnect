# CLIENT-FEEDBACK-1 · Header feedback entry and the feedback dialog

**Status:** `TODO`
**Type:** New Feature
**Depends on:** server FEEDBACK-1 (feedback backlog: `POST /api/feedback`), merged before this is picked up
**Filed:** 2026-12-22, from `/feature feedback` (owner request: a header entry that opens a feedback dialog on the current page). Filed during FEEDBACK-1 pickup, because FEEDBACK-1 named it as filed and it was not.

## What it does

A signed-in user opens a feedback dialog from the app header on whatever page they are on, types a message and sends it. The dialog posts `{message, pagePath}` to `POST /api/feedback` (`pagePath` is the current route, `location.pathname`; the server truncates it to 200). Success closes the dialog with a short confirmation; the message is cleared.

- **Entry point:** an icon button in the header (`aria-label`, visible focus, keyboard reachable), in the shared shell so it shows on every authenticated page. Not shown to a signed-out visitor.
- **Dialog:** a shadcn dialog with one textarea (1 to 2000 characters after trimming, live counter), Send and Cancel. Send is disabled while empty or while sending; the typed text is kept on an error.
- **Data layer:** a `useSubmitFeedback()` mutation hook (TanStack Query); no fetch in components.
- **Error codes (I18N-5 / C12):** en and vi copy in `errors:codes` for `FEEDBACK_MESSAGE_REQUIRED`, `FEEDBACK_MESSAGE_TOO_LONG` and `FEEDBACK_RATE_LIMITED` (5 per hour; the response carries `{seconds}` in `errorParams`, shown as the wait). Add the dialog's row to the I18N-4 consumer-census table in `documentation/md/I18N_READINESS.md`.
- **Copy:** every visible string (entry label, title, placeholder, counter, Send, Cancel, confirmation) has en and vi keys in this ticket.

**Out of scope:** categories, rating, attachments, screenshots, a list of the user's own past feedback, the admin page (CLIENT-FEEDBACK-2), any server change.

**Tests:** Vitest for the dialog (empty disabled, trim, counter, sends `pagePath`, closes and clears on success, keeps text and shows the coded error on 400 and 429 with seconds), the header entry (shown signed in, hidden signed out); MSW handler in `client/e2e/mocks`; a story per state; one e2e flow (open, type, send, confirmation). Mutation check of the key rules. Baseline impact derived from the header change and recorded in the open `BASELINE-UPDATE-<n>` ticket (every page with the header can move).
