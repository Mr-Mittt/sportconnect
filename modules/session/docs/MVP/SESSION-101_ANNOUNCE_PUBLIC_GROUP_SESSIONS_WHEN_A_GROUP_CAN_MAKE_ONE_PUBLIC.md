# SESSION-101 · Announce a public group session in the Home feed (when groups can make a session public)

**Status:** `TODO`
**Type:** New Feature
**Depends on:** SESSION-100 (the announcement post and its trigger) and a ticket, not filed yet, that lets a group make a session public.
**Filed:** 2026-12-09, owner, at the SESSION-100 pickup: a group session is never public today (`SessionServiceImpl.createSession` sets `isPublic` false for a group session, and `GroupSessionOccurrenceGenerator` writes `isPublic(false)`), so SESSION-100 announces standalone sessions only; this ticket decides what happens once a group session can be public.

## What it does

Decide, when groups can turn a session public, whether and how that session is announced like a standalone one. Questions to settle then: is a session announced when it is created public or when it is turned public later (SESSION-100 leaves "becomes public later" out); a group with a recurrence generates many sessions, so skip the generated ones, cap them (one per group per day) or announce each; whose region and which author the post carries (the group has a country and a region of its own, B25, so the group's region is a candidate before the host's); whether the group's own members, who already see the session, should not get it again in Home.

**Out of scope:** letting a group session become public (its own ticket); the SESSION-100 post itself.

**Tests:** to be written at pickup; at least a generated public session does not flood the feed, and the IT of the real write path.
