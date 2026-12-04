# B27 · Remove `GET /api/groups/public`: the suggested-groups endpoint replaced it

**Status:** `TODO`
**Type:** Enhancement (cleanup)
**Depends on:** `B26` and `CLIENT-GROUP-DISCOVERY-1` (`client/docs/BACKLOG_MVP.md`) merged and released: the client must have stopped calling it.
**Filed:** 2026-12-04, the owner combined the group search and the group suggestions into one endpoint (`GET /api/groups/suggested` with `keyword`, `sportIds`, `countryId`, `regionId`) and the Join Group dialog now uses it, so `GET /api/groups/public` is left with no caller. Filed the moment the decision was made, as the API change rules require, instead of a prose follow-up.

`GET /api/groups/public` (`GroupController`, `GroupService.getPublicGroups`, `GroupRepository.searchPublicGroupsWithCounts`, `GroupSearchResponse`) lists public groups by keyword and sport and flags the ones the caller is already in (`isMember`). Its only consumer was the client's `usePublicGroups` hook for the Join Group dialog (checked 2026-12-04: no other backend caller, no other client use). Remove the endpoint, the service method, the repository query, the DTO and their tests, in one change.

**Consumer census at pickup (do it again, not from this note):** `grep` the client (`client/src`, `client/e2e/mocks`, `*.test.tsx`) and every backend module for `groups/public`, `getPublicGroups`, `GroupSearchResponse` and `searchPublicGroupsWithCounts`; the public paths list in root `CLAUDE.md` and `SecurityConfig` does not name this path (it needs a Bearer token like every other group read). Remove `GroupSearchResult` from the client types and `feedKeys.publicGroups` if nothing else uses them. A released client older than the one that dropped the call would get a 404 on the dialog: remove it only after that client is out of use (the release notes' Depends on line).

**Out of scope:** any change to `GET /api/groups/suggested`.

**Tests:** the removed endpoint's tests go with it; an integration check that the path answers 404 is optional.
