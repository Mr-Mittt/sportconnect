# B37 · Group fund: the Treasurer's payment details (QR picture and bank account)

**Status:** `TODO`
**Type:** Feature
**Depends on:** B29 (fund and Treasurer, done), B35 (the picture pattern, done), MEDIA-4 (the `GROUP_FUND_QR` purpose)
**Needed by:** CLIENT-GROUP-FUND-6 (client backlog)
**Filed:** 2026-12-23, from the `/feature group` session. Design and the review answers: `docs/GROUP_FUND_PAYMENT_INFO_DESIGN.md`. **Review gate after this ticket**: the columns and the response shape are reviewed with the owner before the client ticket builds on them.

## What it does

The group fund's Treasurer (and nobody else) can attach payment details to the fund: a QR picture, a bank name, an account number, an account holder and a free note. Every member can read them while the fund is enabled, so they know where to transfer. Nothing is processed or verified: the existing contribution tasks stay the bookkeeping.

## Data (V137, next free number at implementation)

Seven nullable columns on `group_funds` (no table: one set per fund, read with the fund, never queried alone, overwritten in place, nothing grows):
`payment_qr_media_id uuid`, `payment_bank_name varchar(100)`, `payment_account_number varchar(50)`, `payment_account_holder varchar(100)`, `payment_note varchar(500)`, `payment_updated_by uuid`, `payment_updated_at timestamptz`. The H2 mirror gets the same columns. No foreign key (media is another domain; ids only).

## Endpoints (all under `/api/groups/{groupId}/fund`, each returns `GroupFundStateResponse`)

| Method and path | Who | Body |
|---|---|---|
| `PUT /payment-info` | the Treasurer | `{bankName, accountNumber, accountHolder, note}` replaces the four text fields |
| `PUT /payment-info/qr` | the Treasurer | `{mediaId}`: claims a `GROUP_FUND_QR` picture the caller uploaded, releases the previous one in the same transaction, stores the id |
| `DELETE /payment-info/qr` | the Treasurer | releases the picture and clears the id (none stored: unchanged) |

- Text is trimmed; blank is empty (null). The three single-line fields collapse line breaks and runs of spaces to one space; the note keeps line breaks. Too long: `400 GROUP_FUND_PAYMENT_FIELD_TOO_LONG` `{field, max}`. All four blank is allowed (it clears the text).
- Every write sets `payment_updated_by` (the caller) and `payment_updated_at`.
- Order of checks: `404 GROUP_NOT_FOUND`, then `403 GROUP_MEMBER_REQUIRED`, then `409 GROUP_FUND_NOT_SET_UP`, then `403 GROUP_FUND_TREASURER_ONLY` (not the Treasurer, **or a deactivated caller**: explicit `UserService.getActiveUserIds` check, not the filter alone), then the field or media codes. Owner and admin are **not** allowed to edit (they change the Treasurer instead).
- **Concurrency:** every write takes `findByGroupIdForUpdate` and re-checks `treasurer_id` under the lock; `changeTreasurer` takes the same lock, so an old Treasurer's edit racing a Treasurer change loses with `GROUP_FUND_TREASURER_ONLY`. Two edits by the Treasurer serialize, the last wins. The edit never takes the member lock (lock order stays member row, then fund row).
- The details **stay** when the Treasurer changes (owner, 2026-12-23); `payment_updated_by` lets the client warn that they were set by someone who is no longer the Treasurer.

## The response

`GroupFundStateResponse` gains `paymentInfo` (null when nothing is set): `{bankName, accountNumber, accountHolder, note, qrUrl, updatedById, updatedByName, updatedAt}`. `qrUrl` is a signed private URL from **one** `MediaService.getUrls` call (never per row); a name is a display lookup (`getUserSummariesByIds`, a deactivated updater keeps their real name).

Visibility, in `buildState`: any member sees `paymentInfo` while the fund is enabled; owner and admin as today. While the fund is **disabled** a plain member gets nothing (as today); **the Treasurer gets the minimal response plus `paymentInfo` only**, so they can set it before the fund goes on without seeing balances they do not see now.

## Consumer census

- `GroupFundStateResponse` (additive field): `GroupFundController`, `GroupFundServiceImpl`, `GroupFundService`: updated here. Client `types.ts`, `fundTestData.ts`, `hooks.ts`, `GroupFundTab.tsx`, the MSW handler `e2e/mocks/handlers/groups.ts`: updated in CLIENT-GROUP-FUND-6 (filed). `fundTabVisible.ts` reads only `enabled`, `setUp` and flags: compatible as-is. B34's external fund read does not use this response: compatible as-is (re-verified at implementation).
- `GroupFund` builders and the entity: updated here. `schema.sql`: updated here.
- New error codes in `documentation/md/ERROR_CODES.md` § group, and their en/vi copy in `errors:codes`: CLIENT-GROUP-FUND-6 (filed).

## Not logged, not notified

Values are never logged (an account number is personal data): an INFO line names the group, the user and which parts changed. Whether members should be notified when the details change is **logged in `documentation/md/NOTIFICATION_USE_CASES.md`** as a candidate, not built.

## Out of scope

Processing or checking a payment, decoding or checking the QR, a history of past details, an edit by owner or admin, notifications.

## Tests

- Spock (`GroupFundServiceImplSpec`): field rules (trim, blank, line breaks, limits per field), the check order, the Treasurer-only rule, `claim`/`release` order, `updated_by`/`updated_at`.
- `GroupFundIntegrationTest` (real pipeline, MockMvc + H2): 401 anonymous, 403 non-member, 403 owner/admin/plain member, a deactivated Treasurer refused, the visibility matrix (member enabled / disabled, Treasurer disabled, owner), a QR set, replaced (old released) and removed, **a two-thread race of an old Treasurer's edit against `changeTreasurer`**, one `getUrls` call per read. Not run: PostgreSQL's own lock with two instances; a real scan of the stored QR.
- Mutation-check each rule.
