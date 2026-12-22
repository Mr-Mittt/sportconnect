# CLIENT-FEEDBACK-2 · Admin feedback page

**Status:** `DONE` (2026-12-22)
**Type:** New Feature
**Depends on:** server FEEDBACK-1 (feedback backlog: `GET /api/admin/feedback`), merged before this is picked up
**Filed:** 2026-12-22, from `/feature feedback` (owner request: an admin page to read the feedback, paginated). Filed during FEEDBACK-1 pickup, because FEEDBACK-1 named it as filed and it was not.

## What it does

A page in the existing admin area (`client/src/features/admin`, `AdminLayout` and its nav, shown only to a user with the ADMIN role, like the other admin pages) listing every feedback message, newest first, 20 per page, with previous and next paging. Each row shows the sender's avatar and name (`senderName`, `avatarUrl`; a deactivated sender still shows the real name), the message (whole text, line breaks kept), the page it was sent from (`pagePath`, plain text, never a link) and the time (`createdAt`, formatted in the viewer's locale and zone).

- **Data layer:** `useAdminFeedback(page)` query hook over `GET /api/admin/feedback?page&size`, typed 1:1 against the server's `Page<FeedbackAdminResponse>` (`id, userId, senderName, avatarUrl, message, pagePath, createdAt`); keep the previous page while the next loads.
- **States:** loading, empty ("no feedback yet"), error with retry, a non-admin never reaches it (route guard as the other admin pages).
- **Copy:** every visible string with en and vi keys in this ticket.

**Out of scope:** filters, search, reply, status, delete, export, a user link from a row, any server change.

**Tests:** Vitest for the page (rows, order as served, paging, empty, error, real name of a deactivated sender, message with line breaks, `pagePath` not a link), the admin nav entry (admin only); MSW handler; stories per state; an e2e flow (admin opens the page, pages forward). Mutation check of the key rules. Baseline impact derived and recorded in the open `BASELINE-UPDATE-<n>` ticket.

## Decisions at pickup (owner, 2026-12-22)

- **Text is plain English, like the rest of `/admin`** (scope change, replaces "every visible string with en and vi keys"): the admin area is not localized today (`AdminLayout`, `AdminIndex`, `AdminSportsPage` use plain strings and `noHardcodedText.test.ts` skips `features/admin`), so this page follows it. The page shows no server error text: its error state is a fixed English line with a retry button. Localizing the whole admin area is a separate, bigger ticket.
- **The time column is an absolute date and time** in the viewer's locale and time zone (for example "22 Dec 2026, 14:05"), not a relative time.
- **Entry points:** a "Feedback" link in the `AdminLayout` section nav and an entry on `AdminIndex`, route `/admin/feedback` (inside the existing ADMIN-guarded `/admin` route).

## Implementation summary (2026-12-22)

Built as the plan approved at pickup; no divergence.

**Built**
- `features/admin/feedback/`: `types.ts` (`AdminFeedbackItem`, `AdminFeedbackPage` mirroring the server's `FeedbackAdminResponse` and Spring's `Page`), `useAdminFeedback(page)` (`GET /admin/feedback?page=&size=20`, `placeholderData: keepPreviousData`, key `adminKeys.feedback(page)`), `AdminFeedbackRow` (avatar with initials fallback, name or "Unknown user", `<time>` through `formatFullDateTime`, message with `whitespace-pre-wrap` and wrapped long words, page path as plain monospace text), `AdminFeedbackPage` (loading, empty "No feedback yet.", error "Could not load feedback." with Retry, Previous / Next with "Page N of M · T in total", the page in the URL as `?page=` 1-based, a bad value is page 1).
- Wiring: route `feedback` under the ADMIN-guarded `/admin`, a "Feedback" `NavLink` in `AdminLayout`, an entry in `AdminIndex`.
- Mock: `e2e/mocks/handlers/adminFeedback.ts` (45 rows, paged for real, size 20 default and 50 cap), registered in `handlers/index.ts`. Story `AdminFeedbackRow` (Default, UnknownSender, LongUnbrokenText).

**Decisions (owner, 2026-12-22):** plain English like the rest of `/admin` (no en/vi keys; the I18N-4 census row says the page shows no server text); absolute date and time. The page index is 0-based on the wire and 1-based in the URL.

**Census:** new route, hook and mock only; `AdminLayout` and `AdminIndex` gained a link and an entry (compatible as-is). No enum.

**Verification (2026-12-22)**
- `tsc -b` and eslint clean. Vitest `src/features/admin`: 14 files, 146 tests passed before the last two tests were added; `src/features/admin/feedback` 16 passed after.
- **E2E:** the diff adds an MSW handler under `e2e/mocks/**`, so the full `e2e` project ran once (`--workers=2`): 348 passed, 0 failed (the new `admin-feedback.spec.ts` 2 tests, the admin specs and `feedback.spec.ts` also passed when run alone first, 23 of 23).
- **Mutation checks (13, all killed):** Next and Previous handlers (Previous first survived because no unit test clicked it; a test was added), the `?page=` parsing, Previous / Next disabled at the ends, the empty state, "Unknown user", the line-break class, the time format (first survived because the raw ISO string also contains "2026"; the test now asserts the formatted date), the request's page param, `keepPreviousData` (a test was added), the route and the nav link (e2e).
- **Not run:** the real server (the MSW handler mirrors the committed controller; `GET /api/admin/feedback` was not called against a running backend); a screen-reader pass; Storybook was not opened (the story is written, typechecked and linted).
- **Visual-regression expectation:** no baselined surface touched, no baseline change expected (no visual spec draws `/admin`).
