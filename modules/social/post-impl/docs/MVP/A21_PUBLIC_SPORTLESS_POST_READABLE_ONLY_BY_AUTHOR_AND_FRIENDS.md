# A21 · A post with no sport is readable only by its author and friends

**Status:** `TODO`
**Type:** Enhancement (Security)
**Depends on:** none
**Filed:** 2026-12-25, from `/feature media "Allow post image"`. The owner's rule: a user post with neither a sport nor a region is an author-and-friends post, but `PostGate` lets anyone with the link read it when its `visibility` is `public` (B11, B12).

## What it does

`PostGate.isVisibleTo` allows a `USER_FEED` post with no sport and no target only for its author and their friends, whatever its `visibility` field says. The home feed already shows such a post only to its author and friends (the client sends either sport + region or neither).

**Breaks on purpose:** copy-link and the crawler card (B12) for these posts fall back to the generic card, and a stranger's read (B11) answers as for a post they may not see. Run the consumer census at pickup against the shared-links work (client `shared links` chain) before it lands; file what it finds.

**Out of scope:** the picture rule (B13 already hides private pictures), changing what the client sends.

**Tests:** an integration test for every reader type (author, friend, stranger, anonymous) through the real pipeline, plus a mutation check on the new condition.
