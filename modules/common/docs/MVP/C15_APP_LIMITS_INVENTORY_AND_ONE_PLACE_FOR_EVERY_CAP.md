# C15 · Collect every limit of the app in one inventory, and one place to add a new one

**Status:** `TODO`
**Type:** Enhancement (documentation and architecture)
**Depends on:** none
**Filed:** 2026-12-03, owner, while fixing the cap of a member's head-to-head pairs at 1,000 (SESSION-87): "this could be an app limitation, file me a ticket to collect all of them". The limits of the app are spread over constants, entity checks, validators, migrations' check constraints, query page sizes and client code, and each one is documented (if at all) only where it was decided.

**What it does.** Produces `documentation/md/APP_LIMITS.md`: **every limit the app enforces**, one row each, so the owner can see and tune them in one place. A limit is any cap, maximum, minimum, rate or time window that changes what a user sees or what the server keeps: a number of items stored (1,000 pairs per member's head-to-head, 500 history pointers per player), a size (the result schema's 16 KB, an image size), a page size (the leaderboard's 20, the statistics list's 20, a server maximum of 50), a count a user can create (two open seasons per group, a season of at most 31 days, three sport profiles), a rate (the ranking build's one-hour cooldown), a time window (24 hours before a session is counted, 15 minutes before a session to leave it), a text length. For each row: **the value, where it is defined (file and name), what happens at the limit (rejected with which error code, silently dropped oldest-first, truncated), why it is that number (the owner's decision and its date, or "never decided"), and whether the client mirrors it.** Searching `MAX_`, `LIMIT`, `size`, `@Size`, `@Max`, `CHECK (` and the client's page-size constants is the start; the doc says how the list was made and when it was last checked.

**One place to add a new one.** A short rule in `CLAUDE.md` (a new limit gets its row in `APP_LIMITS.md` in the same change, like a new Redis key or port), and a decision recorded in the ticket: whether limits stay constants next to the code that enforces them (the doc is the index) or move into one configuration holder (`AppLimits`, per module, overridable), and which ones, if any, an admin should be able to change without a release.

**Out of scope:** changing any value, building an admin screen for limits, the per-user rate limiting of the API (infra).

**Tests:** none for the doc; if a configuration holder is chosen, a test per moved limit that the old behaviour is unchanged.

**Notification use case:** none.
