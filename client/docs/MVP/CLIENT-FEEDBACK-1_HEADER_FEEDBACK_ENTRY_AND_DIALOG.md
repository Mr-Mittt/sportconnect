# CLIENT-FEEDBACK-1 · Header feedback entry and the feedback dialog

**Status:** `DONE` (2026-12-22)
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


## Decisions at pickup (owner, 2026-12-22)

- **Placement (scope change, replaces "an icon button in the header"):** at `md` and up the entry is a text-and-icon "Feedback" button at the right end of the `NavTabs` row (an action, not a tab: no `aria-current`). **Below `md` it moves to the TopBar, next to the sport switcher dropdown, as a button** (the page's sport dropdown is portalled into the TopBar's slot to the right of the brand; the feedback button sits beside that slot). Only one of the two is rendered at a time (`useMinWidth`), so the page never has two "Feedback" buttons.
- **After a send:** the dialog switches to an inline thank-you state with a Close button (no toast).

## Implementation summary (2026-12-22)

Built as the revised plan approved at pickup (placement per the decisions above); no other divergence.

**Built**
- `src/features/feedback/`: `types.ts` (payload and response mirroring the server DTOs, `FEEDBACK_MAX_LENGTH = 2000`) and `useSubmitFeedback` (`POST /feedback`, message trimmed, `errorDisplay: 'inline'`, coded copy through `getErrorMessage`).
- `shared/components/FeedbackButton` (variants `labeled` for the nav row, `icon` for the phone TopBar), `FeedbackDialog` (controlled; textarea, live counter counted after trimming, Send disabled while empty / over 2000 / sending, inline error line that keeps the text, inline thank-you with one Close button).
- `NavTabs` gets the optional `onOpenFeedback` (button at the right end, `ml-auto`, no `aria-current`); `TopBar` gets the optional `feedbackButton` slot (right of the sport slot). `AppShell` owns the open state and the mutation, mounts the dialog only while open (the draft and the sent state are dropped on every close, `reset()` on close) and renders exactly one entry through `useMinWidth(768)`.
- en/vi: `sharedDialogs.feedbackDialog.*`, `shell.feedback.label`, `errors:codes.FEEDBACK_MESSAGE_REQUIRED / _TOO_LONG / _RATE_LIMITED`. I18N-4 census row added.
- Mock: `e2e/mocks/handlers/feedback.ts` (registered in `handlers/index.ts`); `mockRateLimitedFeedback` triggers the 429.
- Stories: `FeedbackDialog` (Empty, Sending, RateLimited, Sent), `FeedbackButton` (Labeled, Icon), `NavTabs` WithFeedbackButton.

**Decisions:** the dialog counts and checks the trimmed length like the server, so a message of 2000 characters plus padding is accepted; the typed text is kept on every error; below `md` only the icon shows (an `aria-label`), because the TopBar left group has the brand and the sport dropdown already.

**Census:** `NavTabs` and `TopBar` gain optional props only; every existing consumer is compatible as-is (grep of `NavTabs` / `TopBar` importers: `AppShell`, stories, tests). No new enum.

**Verification (2026-12-22)**
- `tsc -b`, `eslint` on the touched folders: clean. Vitest `src/features/feedback`, `FeedbackDialog`, `NavTabs`, `TopBar`, `App.test.tsx`, `src/locales`: 6 files, 45 tests passed.
- **E2E:** the diff touches `src/shared/**` and `e2e/mocks/**`, so the full `e2e` project ran once (`--workers=2`): 345 passed, 1 failed. The failure was `group-stats-reset.spec.ts` test 1 (a click on a disabled, then detached "Refresh" button, a parallel-load race in a spec this ticket does not touch); re-run alone it passed (2 of 2). The new `feedback.spec.ts` (3 tests) and `smoke.spec.ts` passed in both runs.
- **Mutation checks (9, all killed):** Send enabled for an empty message; the `>` / `>=` boundary of the 2000 limit; counting the trimmed length; the sent state; trimming in the hook; the nav button shown without a handler; `pagePath` replaced by `/`; no reset on close (second open shows the old thank-you); the nav button shown below `md`. The last one first **survived**: the 375 px e2e asserted "no Feedback button in the nav row" before the shell had rendered, so a count of 0 was trivially true. The test now waits for the TopBar button and the nav's Home tab first; the mutant is killed.
- **Not run:** the real server (the endpoint contract is the committed FEEDBACK-1 on this branch; the MSW handler mirrors it, `POST /api/feedback` against a running backend was not exercised); touch and screen-reader passes; Storybook was not opened (stories written, typechecked and linted only).
- **Visual-regression expectation:** baselines change (full-page screenshots draw the shell: from 768 up the nav row gains the Feedback button, at 375 the TopBar gains the icon): `group-statistics`, `group-leaderboard`, `profile-statistics`, `profile-posts`, `profile-memories`, `profile-settings`, `profile-settings-inactive`, `home-feed-default`, `home-feed-pickleball`, `home-feed-empty`, `groups-discovery`, `groups-owner-posts`, `groups-member-posts`, `groups-members-tab`, `groups-settings-tab`, `groups-settings-tab-open`, `groups-chat-tab`, each at 375, 768 and 1280 (51 files); recorded in `BASELINE-UPDATE-9` (row added). Dialog, popover and element screenshots do not draw the shell and must come back byte-identical. Visual regression was not run here.
