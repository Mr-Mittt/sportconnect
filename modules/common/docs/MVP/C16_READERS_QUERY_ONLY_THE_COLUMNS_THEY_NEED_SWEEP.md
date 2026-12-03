# C16 · Readers query only the columns they need: sweep the app for entity-wide reads

**Status:** `TODO`
**Type:** Enhancement (architecture, performance)
**Depends on:** SESSION-87 (DONE 2026-12-03: it stated the rule in `CLAUDE.md` and applied it to the statistics member rows: `MemberStatsView`, a record selected by constructor expression; an entity that implements the projection type defeats the projection in Spring Data, so use a record, not an interface the entity implements)
**Filed:** 2026-12-03, owner, at the design of SESSION-87: "that would become the rule of the whole app: only query the needed data (columns), not prioritize the entity sharing". A new jsonb column (`h2h`) was added to `group_member_stats` and `season_member_stats`; the readers that never use it (the leaderboard builder, the statistics list, the season member read) load it anyway because they read the whole entity (`findByGroupIdAndSportId`, `findBySeasonId`, `findById`). SESSION-87 gives those readers projections of exactly the columns they use. This ticket does the same for the rest of the app.

**The rule (from SESSION-87):** a query reads only the columns it needs. An entity is the unit of a **write** (and of a read that updates what it loaded); a read-only screen or job selects a projection (an interface or a record with the needed columns, a constructor expression in JPQL, or a DTO query). A wide column (jsonb documents, history lists, long text, image data) is never loaded by a reader that does not use it.

**What it does.** Goes through every repository and every service that reads entities for a read-only purpose, finds the readers that load a wide column they do not use (start with the entities that have jsonb or long-text columns: the statistics rows, `user_sport_stats` and its `history`, sessions' `attributes`, the sport's schema documents, posts, notifications), lists them in the ticket, and replaces each with a projection query, with a test that the read still answers the same. Entities that are read only to be written stay as they are.

**Out of scope:** changing what is stored, changing a screen's data, a rule that tools enforce it (a later idea: an ArchUnit check that a read-only service method does not return a wide entity).

**Tests:** per reader changed, the existing test of the screen or job still passes and one test pins that the projection query does not select the wide column (a repository slice test or a SQL-capturing test).

**Notification use case:** none.
