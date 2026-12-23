# CLIENT-GROUP-FUND-6 · The group fund's payment details on the Fund tab

**Status:** `DONE` (2026-12-23)
**Type:** Feature
**Depends on:** B37 (server, group backlog), CLIENT-MEDIA-3 (the no-crop upload), CLIENT-GROUP-FUND-1 and -2 (the tab, done)
**Filed:** 2026-12-23, from the `/feature group` session. Design: `modules/social/group-impl/docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`.

## What it does

**Every member (fund enabled)** sees a payment card on the Fund tab: the QR picture (tap to enlarge), the bank name, the account number with a **Copy** button, the account holder and the note (line breaks kept, plain text, never a link or HTML). Under it: "Set by {name} on {date}"; when that person is **not the current Treasurer**, a warning that the details were set by a previous Treasurer and should be confirmed with the current one. Nothing set: members see nothing (no empty card); the Treasurer sees an "Add payment details" prompt.

**The Treasurer** gets an Edit dialog on that card: the four text fields (counters at the server limits: 100 / 50 / 100 / 500), the QR (upload through `useImageUpload('GROUP_FUND_QR')`, replace, remove). Text saves with `PUT /fund/payment-info`; a QR is attached with `PUT /fund/payment-info/qr` once uploaded, removed with `DELETE`. The Treasurer can edit while the fund is off (the server answers `paymentInfo` to them only).

Owner and admin see the card but have no edit button (they change the Treasurer instead).

## Client work

- `types.ts`: `paymentInfo` on `GroupFundState` and the three payload types, hand-mirrored from B37; `hooks.ts`: `useSetFundPaymentInfo`, `useSetFundPaymentQr`, `useRemoveFundPaymentQr` (inline error display, invalidate the fund state); the signed `qrUrl` expires after an hour, so the state query refetches on window focus as it already does and the image falls back to a placeholder on error.
- Components: `FundPaymentCard`, `FundPaymentDialog` (+ stories, tests), a QR lightbox (the existing image viewer if one fits).
- **i18n (en and vi, same ticket):** the card and dialog copy under the fund namespace; `errors:codes` for `GROUP_FUND_TREASURER_ONLY` and `GROUP_FUND_PAYMENT_FIELD_TOO_LONG` (and the media codes already there); the **I18N-4 census row** in `documentation/md/I18N_READINESS.md`.
- MSW: the fund state handler in `e2e/mocks/handlers/groups.ts` carries `paymentInfo`; handlers for the three endpoints mirror B37's rules, incl. the visibility cases (a plain member while the fund is off gets none).
- Mobile (under `md`): the card stacks, the QR shown at full width of the column.

## Out of scope

Server changes, payments, notifications, a history of old details.

## Tests

Vitest per component (member, Treasurer, owner/admin, nothing set, previous-Treasurer warning, copy, validation counters, error on save keeps the typed text), a Playwright flow at 1280 and 375 (Treasurer sets and replaces; a member sees and copies), mutation checks per rule, a keyboard pass. Baseline impact: the fund tab is not in a visual spec, to be confirmed and recorded in the open `BASELINE-UPDATE-<n>`. Not run: a real banking-app scan of the stored QR.

## Summary (2026-12-23)

- `types.ts` (`paymentInfo`, `GroupFundPaymentInfo`, `UpdateFundPaymentInfoPayload`, `FUND_PAYMENT_LIMITS`), `hooks.ts` (`useSetFundPaymentInfo`, `useSetFundPaymentQr`, `useRemoveFundPaymentQr`, inline errors, the answer goes straight into the fund state cache).
- `FundPaymentCard` (QR button opening a dialog, a placeholder when the signed URL no longer loads, Copy via the clipboard with a toast, note as plain text with `whitespace-pre-wrap`, setter line, previous-Treasurer warning when `updatedById` is not the current `treasurerId`, nothing for a member when nothing is set, an Add prompt for the Treasurer) and `FundPaymentDialog` (four fields with counters that count like the server, QR applied at once through `useImageUpload('GROUP_FUND_QR')` with no crop dialog). Wired in `GroupFundTab` in both the enabled and the disabled branch.
- **Decision (open question, resolved):** `isFundTabVisible` also shows the tab to the Treasurer while the fund is off, because the server lets them edit then; the tab shows the note and only the card.
- en/vi copy under `groups:fund.payment.*`, `errors:codes` for the two B37 codes, I18N-4 census row, MSW handlers mirroring B37 (check order, cleaning, limits, visibility while off), `mockQrUrl`.
- Tests: Vitest `FundPaymentCard.test.tsx` (8), `fundTabVisible.test.ts` (+1); `group-fund.spec.ts` +3 (member read/copy/enlarge, Treasurer add/replace/remove, over-limit). 2 mutations killed (the Treasurer branch of `isFundTabVisible`, the previous-Treasurer warning).
- Storybook: `FundPaymentCard.stories.tsx` (5 states); the dialog has no story.
- Not done: a real-server run, a 375 px pass, a keyboard pass by hand, a real banking-app scan.
- Baseline impact: no visual spec draws the fund tab, none expected.
- **Scope change (owner, 2026-12-23):** picking a QR file opens the shared crop dialog with a square frame (`kind="qr"`); the upload starts when "Use this crop" is pressed (see CLIENT-MEDIA-3). Test: `GroupFundTabQr.test.tsx`; the e2e flow clicks "Use this crop".
