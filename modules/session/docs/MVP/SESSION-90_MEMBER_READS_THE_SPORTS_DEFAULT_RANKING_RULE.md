# SESSION-90 · Any signed-in user reads a sport's default ranking rule

**Status:** `DONE`
**Type:** New feature (extends SESSION-54 slice B)
**Depends on:** SESSION-54 (done), SESSION-84 (the group's stat list, done); CLIENT-SESSION-73 uses it
**Filed:** 2026-12-01, owner, while reviewing the ranking parts of CLIENT-SESSION-62: "Reset to default" on a ranking part should fill the four slots with the **sport's** rule. The sport's rule lives in `sport_ranking_rules` and is readable only through the ADMIN API (`/api/admin/sessions/ranking/rules/{sportId}`); the member read `GET /api/sessions/group/{groupId}/leaderboard/rules` returns the group's own rules only, so the client can show no slots for "the sport's rule" today.

**What it does.** A new read, `GET /api/sessions/group/{groupId}/leaderboard/rules/default`, any member of the group (403 `SESSION_GROUP_MEMBER_REQUIRED`; 404 `GROUP_NOT_FOUND` first, the same order as the group's rules read). It answers the rule the **sport** sets for each board kind, as a list of `RankingRuleResponse` shaped items (`kind`, `sort` of `{key, dir}` or a weighted `{sum, dir}`, `require` of `{key, op, value}`); a kind the sport has no rule for is missing from the list. The sport is the group's. The rule is read through the group's own stat list (`Resolved.retainedFor(view)`, SESSION-84): keys on stats the group does not collect are dropped, and a kind left with no sort key is omitted, so what the client shows is what the board would use if the group removed its own rule. The existing `GET .../rules` and its shape do not change.

**Edge cases.** A group whose sport has statistics off: the rules read is still allowed (an empty list, no rule is built). A deactivated caller is refused by the per-request gate as on every endpoint. A country rule never applies to a group board (owner, 2026-11-26), so only the SPORT-scope rule is read.

**Client-visible:** no new enum value; the client mirrors the answer's shape (`RankingRule`, already in `shared/types/leaderboard.ts`); the client half is CLIENT-SESSION-73.

**Out of scope:** changing a sport's rule (the admin API, CLIENT-SESSION-72), any change to how boards are built.
**Tests:** unit for the read (retained keys, kind dropped when empty, no rule) and one real-pipeline integration test in `server/src/test/java/com/sportconnect/integration/` (member 200, non-member 403, missing group 404, the group's own stat list narrowing the answer), because it is an access-controlled read.

## Scope change (owner, 2026-12-01, at the pickup): any signed-in user, not a group member, and by sport, not by group

The read is **not** gated by a group: any signed-in user may read it, so it is a read of a **sport's** default rule, not of a group's view of it. This replaces the section above (title, path, gate and narrowing):

- **Endpoint:** `GET /api/sessions/ranking/rules/{sportId}` (the non-admin twin of `GET /api/admin/sessions/ranking/rules/{sportId}`), `ROLE_USER`, behind the per-request active gate. No group, no member check.
- **Answer:** the sport's **SPORT-scope** rules, one per board kind, as `RankingRuleResponse` items (`kind`, `sort`, `require`); a kind the sport has no rule for is missing. A country rule is never returned (it never applies to a group board, 2026-11-26).
- **Errors:** a missing sport, or a sport whose statistics switch is off, is 404 `SPORT_NOT_FOUND` (the same answer the region and country boards give, `requireSportOn`).
- **No narrowing by a group's stat list** (there is no group): the rule is returned as the admin set it. The client (CLIENT-SESSION-73) drops the keys the group does not collect and the single-only keys of a Pair part, which it already knows.
- **Privacy:** the rule is configuration of a public ranking (which stats order the boards everyone can read), not personal data.
- **Tests:** unit for the read (SPORT scope only, kinds, statistics off is 404) and one real-pipeline integration test: a signed-in non-admin 200, an unauthenticated 401, a missing sport 404, a sport with statistics off 404, a country rule not returned.
- **Out of scope** (unchanged): changing a sport's rule (CLIENT-SESSION-72), any change to how boards are built.

## Summary (closed 2026-12-01)

**Approved plan, as built.** `GET /api/sessions/ranking/rules/{sportId}` (`LeaderboardController.getSportDefaultRules`, `@PreAuthorize("hasRole('USER')")`) calls the new `RankingRuleService.listSportDefaultRules(Long sportId)` (`session-api`; `RankingRuleServiceImpl`, `@Transactional(readOnly = true)`): the sport must exist and have its statistics switch on, then `SportRankingRuleRepository.findAllOfSport` is filtered to `scopeType = SPORT` and mapped by the existing `toResponse` (no new DTO). The "statistics off or missing sport is 404 `SPORT_NOT_FOUND`" rule was a private method of `LeaderboardServiceImpl`; it is now one package-private `StatisticsSportCheck.requireOn` used by both, so the board reads and this read cannot drift (the two imports it left unused in `LeaderboardServiceImpl` were removed). No migration, no entity, no new status, no async work: a pure read.

**Scope change at the pickup (owner, 2026-12-01).** The ticket was filed as a member read of a group's view of the sport's rule. The owner changed it to "any user, not member": the read is by sport, with no group, no member gate and no narrowing by a group's stat list; CLIENT-SESSION-73 narrows on the client. The ticket and CLIENT-SESSION-73 were rewritten first (section "Scope change").

**Design review (in the plan, restated).** Table or column: neither. Statuses: none. Async or scheduled work and two at once: none, nothing is written. Identity and time: nothing time-based. Failure and visibility: a coded 404 whose client copy already exists (`SPORT_NOT_FOUND`); an operator needs nothing new. Not proven here: PostgreSQL's own plan for `findAllOfSport` (the admin list already runs the same query).

**Consumer census.** `RankingRuleService` (new method; the only implementer is `RankingRuleServiceImpl`, Spock specs that mock it are unaffected: compatible as-is), `LeaderboardServiceImpl` (its private check moved to the shared helper: updated here, covered by `LeaderboardRankingIntegrationTest`), `LeaderboardController` (one new endpoint, none changed). Client: no consumer yet; CLIENT-SESSION-73 (filed, depends on this ticket) adds its MSW handler and hook. Account lifecycle: the per-request gate refuses a deactivated caller (401, tested); no per-user data is read.

**Client-visible.** No new enum value, error code or server text: the answer reuses the `RankingRuleResponse` shape the client already mirrors (`RankingRule`) and `SPORT_NOT_FOUND` already has its en and vi copy. Registered nothing new in `ERROR_CODES.md` (the code exists).

**Tests.** `SportDefaultRulesSpec` (4: SPORT scope only and as stored, no default rule is an empty list, statistics off is 404 and reads no rule, a missing sport is 404). `SportDefaultRankingRuleIntegrationTest` (5, real token, MockMvc, H2): a non-admin signed-in user reads the SPORT rules while a COUNTRY and a GROUP row exist and are not returned, a kind with no rule is missing, no rule at all is an empty list, a missing sport and a statistics-off sport are 404 `SPORT_NOT_FOUND`, an anonymous and a deactivated caller are 401. Mutation check: 3 of 3 killed (drop the SPORT filter, drop the statistics check, make the check never throw), each by both the spec and the integration test.

**Run.** `:modules:session:session-impl:test` passed. The whole `:server:test` (2026-12-01, 11.5 minutes): 1,155 tests, 7 failed, all in the user module and none touching this change: `UserFriendEventsConsumerIntegrationTest` (3, a real RabbitMQ container, `Connection refused`) and `UserIdentifierConstraintsIntegrationTest`, `UserLookupAccessIntegrationTest`, `UserNameSearchIntegrationTest` (`initializationError`, the context did not start). The four classes passed together when re-run alone (BUILD SUCCESSFUL in 1m 39s), so they are container start-up flakes under the full run, like the SessionEventsConsumer one on record, not a regression; `LeaderboardRankingIntegrationTest` and every other session integration test passed in the full run. Not run: PostgreSQL itself, two real instances (a read, so nothing to race).
