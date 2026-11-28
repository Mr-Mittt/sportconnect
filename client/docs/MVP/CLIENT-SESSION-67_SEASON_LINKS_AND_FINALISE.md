# CLIENT-SESSION-67 · Season links (a manual season) and finalise, with the early-finalise warning

**Status:** `TODO`
**Type:** Feature · **Depends on:** CLIENT-SESSION-43 (the season screens), CLIENT-SESSION-64 (the design); server: SESSION-55 (done)
**Filed:** 2026-11-28, UI chain CLIENT-SESSION-63. Extracted from CLIENT-SESSION-43; contract notes are in that ticket's Delta sections of 2026-11-28 (slices 1 and 2) and its Decision 2026-11-28.

**Links.** On a MANUAL season that is `ONGOING` or `COMPLETED`: a picker of the group's sessions whose start lies inside the season's range, to add and remove (`GET|PUT .../seasons/{id}/sessions`, `{add, remove}`, at most 20 ids in each list per call). Adding a session the engine has already counted counts it at once; **removing one takes its games back out of the season's numbers at once** (the screen says so before the owner confirms). Errors (en and vi): `SESSION_SEASON_LINKS_NOT_ALLOWED`, `SESSION_SEASON_SESSION_INVALID` (`reason`: `NOT_FOUND`, `NOT_IN_GROUP`, `OUT_OF_RANGE`, `TOO_MANY`). An AUTO season shows no picker ("every session of the group inside the dates counts").

**Finalise.** An owner or admin of a `COMPLETED` season sees **Finalise now** (`POST .../seasons/{id}/finalise`; 409 `SESSION_SEASON_NOT_FINALISABLE`). The season is finalised by itself 24 hours after its end, so the action says what it does (counts the sessions the engine has not counted yet and freezes the season). **The early-finalise warning (owner decision, 2026-11-28):** before the guard has passed, the screen looks for sessions inside the season's range that are not `COMPLETED` or `CANCELLED` (the existing group session lists, or the linked sessions of a MANUAL season) and, if there are any, warns that finalising now leaves them out for good and offers "wait for the automatic finalise". A `FINALISED` or `CANCELLED` season shows frozen numbers and no actions.

**Out of scope:** the season's statistics and board (CLIENT-SESSION-68), the thread (69), the KPI (70).

**Tests:** hook, picker and finalise components with stories for each state, MSW, Vitest, a scoped e2e (link, unlink, finalise with and without the warning), en and vi, I18N-4 rows. Baselines in `BASELINE-UPDATE-1`.
