# Group fund: the Treasurer's payment details (design)

**Date:** 2026-12-23 (the `/feature group` session). **Owner decisions** are marked.
**Tickets:** MEDIA-4 (media), B37 (group), CLIENT-MEDIA-3 and CLIENT-GROUP-FUND-6 (client). One PR, **review gate after B37**.

## What and for whom

The group fund's Treasurer attaches payment details to the fund: a QR picture, bank name, account number, account holder and a note. Members read them to know where to transfer. Nothing is processed or verified; the fund's tasks stay the bookkeeping. Out of scope: payments, QR decoding or checking, a history, an edit by owner or admin, notifications.

## Owner decisions (2026-12-23)

- Any group member sees the details (while the fund is enabled). Only the Treasurer edits (owner and admin do not).
- Fields: QR image, bank name, account number, account holder, free note.
- The details **stay** when the Treasurer changes (the new Treasurer edits them). Guard accepted: who set them and when are stored, and the client warns when the setter is no longer the Treasurer.
- The Treasurer can edit while the fund is disabled.

## Design review

- **Table or column:** seven nullable columns on `group_funds`. One set per fund, written by the Treasurer, read with the fund, never queried or joined alone; overwritten or cleared in place, so nothing grows and no retention rule is needed. The QR is a media id (ids only across domains, no foreign key).
- **Statuses:** none (set or empty).
- **Async work:** none; media's existing sweep deletes a released QR.
- **Two at once:** every write takes the fund row lock (`findByGroupIdForUpdate`) and re-checks the Treasurer under it. `changeTreasurer` takes the same lock, so an old Treasurer's edit racing a change loses (403). Two edits serialize, the last wins. No member-row lock (lock order stays member then fund).
- **Identity and time:** none beyond `payment_updated_at` (an instant, display only).
- **Failure and visibility:** an INFO line (group, user, which parts); values are never logged. The user sees coded errors.
- **What the tests prove:** the boundary (401, 403, deactivated Treasurer, visibility matrix), the race on H2 with two threads, one `getUrls` call per read. **Not provable here:** PostgreSQL's own lock with two instances, a real scan of the stored (WebP re-encoded) QR by a banking app: the owner checks that after the first deploy.

## Why a new media purpose

`GROUP_AVATAR` crops square and shrinks to 256 px; `GROUP_COVER` crops to 3:1. A QR needs the whole picture at about 800 px. `GROUP_FUND_QR`: private bucket, shape FIT (full 800, thumb 240, never cropped, never enlarged), V136 widens `chk_media_purpose`.

## Argued against the plan

- *Separate QR endpoints instead of one PUT:* the picture is uploaded first and claimed after, as B35 does; one body would mix a claim with text and make "keep the picture" ambiguous.
- *A table for the details:* nothing queries it by id, nothing joins it, and it has no history, so columns win.
- *Kept details after a Treasurer change* could send money to the old account: the stored setter and the client warning are the guard; the alternative (clearing on change) was offered and declined.
- *Treasurer sees `paymentInfo` while the fund is off* widens one field for one person; balances stay hidden as today.

## Not changing

Fund tasks, balances and the group outbox, B34's external fund read, group avatar and cover, `changeTreasurer` itself.

## Notification candidate

"Tell members when the payment details change?" is logged in `documentation/md/NOTIFICATION_USE_CASES.md`; not built.
