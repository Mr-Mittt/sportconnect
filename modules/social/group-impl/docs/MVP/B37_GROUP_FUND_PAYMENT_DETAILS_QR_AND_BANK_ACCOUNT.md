# B37 · Group fund: the Treasurer's payment details (QR picture and bank account)

**Status:** `DONE` (2026-12-23)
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

## Implementation summary (2026-12-23)

- **V137** adds the seven nullable `payment_*` columns to `group_funds` (and to the H2 mirror). `GroupFund` carries them (writable); nothing else about the entity changed.
- **API (group-api):** `UpdateGroupFundPaymentInfoRequest`, `SetGroupFundPaymentQrRequest`, `GroupFundPaymentInfoResponse`; `GroupFundStateResponse.paymentInfo`; `GroupFundService.setPaymentInfo` / `setPaymentQr` / `removePaymentQr`.
- **Impl:** `GroupFundServiceImpl` takes `MediaService`; every write goes through `lockFundForTreasurer` (fund row lock, Treasurer re-checked under it, explicit active check). `GroupFundPaymentText` holds the pure field rules. `buildState` adds `paymentInfo` (one batch name lookup for the Treasurer and the setter, one `getUrls` call for the picture) and the disabled-fund rule (a plain member nothing, the Treasurer only `paymentInfo`). `GroupFundController`: `PUT /payment-info`, `PUT` and `DELETE /payment-info/qr`.
- **Codes:** `GROUP_FUND_TREASURER_ONLY` (403) and `GROUP_FUND_PAYMENT_FIELD_TOO_LONG` (400, `{field, max}`) in `ERROR_CODES.md`; the client copy is CLIENT-GROUP-FUND-6 (filed).
- **Docs:** SERVER release note, `GROUP_FUND_DESIGN.md` delta, group `CLAUDE.md` (endpoints and rule 17), `NOTIFICATION_USE_CASES.md` candidate (filed at design time).
- **Consumer census (re-run):** `GroupFundStateResponse` is additive: `GroupFundController`, `GroupFundServiceImpl`, `GroupFundService` updated here; the client mirrors (`types.ts`, `fundTestData.ts`, `hooks.ts`, `GroupFundTab.tsx`, MSW `groups.ts`) are CLIENT-GROUP-FUND-6 (filed); `fundTabVisible.ts` compatible as-is. B34 (external fund read) is not built yet and defines its own response: compatible as-is. `GroupFundServiceImplSpec` updated for the new constructor argument.

## Verification

- `:modules:social:group-impl:test`: 356 tests, 0 failures (new: `GroupFundPaymentInfoSpec` 15, `GroupFundPaymentTextSpec` 6).
- `GroupFundPaymentInfoIntegrationTest` (real MinIO, MockMvc, H2): 12 of 12: the Treasurer writes and a member reads; blank clears; limits name the field; owner, admin, member, non-member, anonymous, unknown group and no fund all refused in order with nothing claimed; a deactivated Treasurer (the filter's cache window and a never-active user, and the service on its own); QR attach, same id again, replace (old released), remove (released), another user's picture and another purpose are `MEDIA_NOT_FOUND`; a signed URL really serves WebP; one `getUrls` call per read and none without a picture; the disabled-fund visibility matrix; details stay after a Treasurer change and the old Treasurer is refused; **a two-thread race of an old Treasurer's edit against `changeTreasurer` (6 rounds)**: an accepted edit was written before the change, a refused one left nothing.
- Regression: `GroupFundIntegrationTest` 24, `GroupFundTaskIntegrationTest` 31, `GroupFundTaskOutboxIntegrationTest` 5, `GroupFundTaskPostgresRaceTest` 6, `GroupPictureIntegrationTest` 15: all green.
- **16 mutations killed** (Treasurer check, active check, fund read without the lock, old QR not released, wrong purpose, remove not releasing, text write not stamped, a member seeing a disabled fund's details, the Treasurer not seeing them, the setter lookup, blank not empty, limit off by one, line breaks kept in single-line fields, note collapsed, note limit, the same QR not a no-op); the real code restored and re-run green.
- **Not run:** PostgreSQL's own row lock with two instances (the race is H2 and one JVM); a real banking-app scan of the stored QR; the real-endpoint check against a running server (the client MSW mirrors these shapes in CLIENT-GROUP-FUND-6). **Review gate:** the columns and the response shape are for the owner's review before CLIENT-MEDIA-3 and CLIENT-GROUP-FUND-6 build on them.
