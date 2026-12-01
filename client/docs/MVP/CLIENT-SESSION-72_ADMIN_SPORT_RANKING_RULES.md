# CLIENT-SESSION-72 · Admin: a sport's ranking rules

**Status:** `TODO`
**Type:** Feature
**Depends on:** SESSION-54 (the admin rules API, done), CLIENT-SESSION-42 (the boards, done)
**Filed:** 2026-12-01, found at the pickup of CLIENT-SESSION-42: the dev database had **no ranking rule at all** (`sport_ranking_rules` empty), so no board was ever built and a group with statistics (group 46) showed "No board yet" to everyone, even after "Build now". The rules are an ADMIN-only API with **no screen**: CLIENT-SESSION-66 (the group's own rule) leaves "the sport's and a country's rules" out of scope.

An admin screen, in the admin sport page (`/admin/sports/:sportId`, next to the Record schema and the Statistics and ranking switch of SPORT-19), to read and change how a sport's leaderboards are ordered:
- list the sport's rules (`GET /api/admin/sessions/ranking/rules/{sportId}`), the default (scope SPORT) first, then a country's;
- add or replace a rule (`PUT .../rules/{sportId}`: `scopeType` SPORT or COUNTRY with `scopeId`, `kind` SINGLE or PARTNER, `sort` of `{key, dir}` or a weighted `{sum, dir}`, at most four, and `require` conditions `{key, op, value}`, at most six) and remove one (`DELETE`);
- a "rebuild now" for the sport (`POST .../{sportId}/rebuild`).

Example (Badminton, owner asked 2026-12-01): sort `wins DESC`, `games ASC`.

**To decide when it is picked up (owner):** whether country rules are in the first version; whether a sport with statistics on and **no rule** should say so to its admin (and to a group owner, whose board is empty for this reason) instead of the plain "No board yet".

**Out of scope:** the group's own rule (CLIENT-SESSION-66), a season's rule (CLIENT-SESSION-43).
