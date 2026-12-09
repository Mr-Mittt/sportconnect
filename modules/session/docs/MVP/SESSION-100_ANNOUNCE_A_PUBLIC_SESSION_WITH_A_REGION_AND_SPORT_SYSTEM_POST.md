# SESSION-100 · Announce a public session with a region and sport system post in the Home feed

**Status:** `TODO`
**Type:** New Feature
**Depends on:** none. The client part is CLIENT-SESSION-78 (filed alongside).
**Filed:** 2026-12-09, owner: a public session should reach other users' Home feeds as an announcement, so nearby players of the sport can discover and join it.

## What it does

When a session is created with `is_public = true` and at least one open slot, the session module creates a system post, authored by the session's creator, targeted at the session's region (from the session's location) and its `sportId`. It appears in the Home feed of users in that region who pass the feed's sport filter. Opening it opens the session.

The trigger trusts `is_public` and the open-slot count, not "standalone": a group session is private today, but groups will be able to turn a session public later, and then it follows the same rule. The post is server-generated (no user text, no hashtags) and nobody can edit or delete it, as in B9. It reuses the feed's existing region, country and sport targeting (`targetRegionId`, `targetCountryId`, `sportId`, see `PostRepository.FEED_SOURCES`) with a new post type, e.g. `SESSION_ANNOUNCEMENT`, carrying the session id so a click can open the session. **What the post says (stored text or structured fields the client renders) is decided during implementation** (owner, 2026-12-09).

**Edge cases:** the host is deactivated, so no post is created (and one already there is not shown while the author is deactivated, via the display lookup rule). No open slots at creation, so no post. The post is not removed when the session later fills, is cancelled or passes; opening it shows the session's current status. A recurrence-generated group session that is public would create one post per generated session, so decide at pickup whether to skip generated sessions or cap them. The new `postType` value needs the `chk_post_type` check constraint updated (migration) and an IT test for the real write path.

**Notifications:** none (the feed is the channel).

**Out of scope:** the client card (CLIENT-SESSION-78); announcing a session that becomes public later; announcing again when slots re-open; a post per participant change; a setting to opt out; per-user notification.

**Tests:** public session with slots creates one post with the right region, country, sport and session id; private session, zero slots and deactivated host create none; the post is visible only through the feed targeting and cannot be edited, deleted or created through `POST /api/posts`; IT through the real DB (the check constraint) and the feed query (sport and region filters).
