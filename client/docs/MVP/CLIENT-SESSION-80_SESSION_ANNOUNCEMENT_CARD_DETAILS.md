# CLIENT-SESSION-80 · Session announcement card details

**Status:** `TODO`
**Type:** Enhancement
**Depends on:** CLIENT-SESSION-78 (the card, title only), SESSION-102 (the batch read, session backlog)
**Filed:** 2026-12-10, owner, at the CLIENT-SESSION-78 pickup: that ticket shows the title only; the details are split off because the post carries just `{ sessionId, title }` and a per-card fetch would be N+1.

## What it does

The Home feed `SessionAnnouncementCard` shows the session's current details from the SESSION-102 batch read, one request per feed page through a `useSessionAnnouncementData(sessionIds)` hook (TanStack Query), in the owner's wording (Vietnamese, with an English equivalent):

```
đã tạo buổi chơi
 - Sân: {location name} [location note]
 - Lúc: {start time} - {end time}
cần
 - {open slot} bạn [{male slot} nam, {female slot} nữ]
phí
 - miễn phí / chia đều / {fee amount} [(fee note)]
```

A bracketed part is hidden when its value is empty or null (the note, the male/female split when no gender slots are set, the fee note). The card shows the title and a skeleton for the details until the read returns, and falls back to the title-only card if it fails. A session the read marks unavailable shows the existing "not available" state, and the session's current status (cancelled, finished) is shown. Texts en and vi in this ticket; no English-only.

**Out of scope:** the batch endpoint (SESSION-102); other feeds (Home only); a share card.

**Tests:** Vitest card test for each hidden-part case and the fee variants, en and vi; a Playwright flow with an MSW mock for the batch read.
