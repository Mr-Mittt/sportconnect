# SESSION-90 · A member reads the sport's default ranking rule of their group

**Status:** `TODO`
**Type:** New feature (extends SESSION-54 slice B)
**Depends on:** SESSION-54 (done), SESSION-84 (the group's stat list, done); CLIENT-SESSION-73 uses it
**Filed:** 2026-12-01, owner, while reviewing the ranking parts of CLIENT-SESSION-62: "Reset to default" on a ranking part should fill the four slots with the **sport's** rule. The sport's rule lives in `sport_ranking_rules` and is readable only through the ADMIN API (`/api/admin/sessions/ranking/rules/{sportId}`); the member read `GET /api/sessions/group/{groupId}/leaderboard/rules` returns the group's own rules only, so the client can show no slots for "the sport's rule" today.

**What it does.** A new read, `GET /api/sessions/group/{groupId}/leaderboard/rules/default`, any member of the group (403 `SESSION_GROUP_MEMBER_REQUIRED`; 404 `GROUP_NOT_FOUND` first, the same order as the group's rules read). It answers the rule the **sport** sets for each board kind, as a list of `RankingRuleResponse` shaped items (`kind`, `sort` of `{key, dir}` or a weighted `{sum, dir}`, `require` of `{key, op, value}`); a kind the sport has no rule for is missing from the list. The sport is the group's. The rule is read through the group's own stat list (`Resolved.retainedFor(view)`, SESSION-84): keys on stats the group does not collect are dropped, and a kind left with no sort key is omitted, so what the client shows is what the board would use if the group removed its own rule. The existing `GET .../rules` and its shape do not change.

**Edge cases.** A group whose sport has statistics off: the rules read is still allowed (an empty list, no rule is built). A deactivated caller is refused by the per-request gate as on every endpoint. A country rule never applies to a group board (owner, 2026-11-26), so only the SPORT-scope rule is read.

**Client-visible:** no new enum value; the client mirrors the answer's shape (`RankingRule`, already in `shared/types/leaderboard.ts`); the client half is CLIENT-SESSION-73.

**Out of scope:** changing a sport's rule (the admin API, CLIENT-SESSION-72), any change to how boards are built.
**Tests:** unit for the read (retained keys, kind dropped when empty, no rule) and one real-pipeline integration test in `server/src/test/java/com/sportconnect/integration/` (member 200, non-member 403, missing group 404, the group's own stat list narrowing the answer), because it is an access-controlled read.
