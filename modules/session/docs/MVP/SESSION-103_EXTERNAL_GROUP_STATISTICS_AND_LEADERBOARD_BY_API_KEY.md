# SESSION-103 · External group statistics and leaderboard by API key

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B33 (the key), A40 (the chain)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`).

## What it does

Two read-only endpoints for the group the key belongs to, with no user caller:

- `GET /api/external/group/stats` (pageable) returns the existing `GroupStatisticsResponse` shape.
- `GET /api/external/group/leaderboard?kind&cursor&size` returns the existing group board.

Both services check membership of the caller first (`requireGroupMember`) and pass the caller through. Add external variants that skip the member check, take the group id only, and:

- check the group is active (`isGroupMember` gave that check for free before) and 404 `GROUP_NOT_FOUND` otherwise;
- read the group's sport without a caller (`groupService.getGroup(groupId, callerId)` must be checked with a null caller; if it cannot be used, add `getGroupSportId(groupId)` to `GroupService`), keep the 400 `SESSION_SPORT_REQUIRED` and the statistics-enabled 404;
- make `LeaderboardServiceImpl.page(...)` null-safe for the caller (no "my place" row).

Members stay named by group member numbers (SESSION-81), so no personal data leaves. Share the mapping with the member-facing methods, do not copy it.

## Consumer census at pickup

`StatisticsService.getGroupStatistics`, `LeaderboardService.getGroupBoard`, `groupSubjects`, `listMembers`, `page(...)` and every caller; the client readers stay untouched (list them as compatible as-is).

## Out of scope

Per-member statistics, head to head, ranking rules, refresh, writes.

## Tests

Spock for the caller-free methods; an integration test through the real chain: valid key 200 for both endpoints, wrong or revoked key 401, inactive group 404, no caller-specific field in the body, paging and `kind` work; mutation-check. SERVER release-note line.
