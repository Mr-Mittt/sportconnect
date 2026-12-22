# CLIENT-FEEDBACK-2 · Admin feedback page

**Status:** `TODO`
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
