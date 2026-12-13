# B34 · External group fund read by API key

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B33 (the key), A40 (the `/api/external/**` chain)
**Filed:** 2026-12-13, from `/feature` (design: `documentation/md/GROUP_EXTERNAL_API_KEY_DESIGN.md`).

## What it does

`GET /api/external/group/fund` returns the fund summary of the group the key belongs to, with no user caller.

- `GroupFundServiceImpl.getExternalState(groupId)`: `requireActiveGroup` (404 `GROUP_NOT_FOUND` when the group is inactive), then the shared mapping, extracted from `buildState` rather than copied.
- New `GroupFundExternalResponse`: `setUp`, `enabled`, `currency`, `openingBalance`, `balance`, `treasurerName`. No `ownerOrAdmin`, `treasurer` or `treasurerId`.
- Decide at pickup what a fund that is not set up or switched off shows (proposal: `setUp` / `enabled` flags and no amounts).
- Controller under `/api/external/group`, the group id read from the A40 authentication, never from the request.

## Edge cases

Inactive group 404; the owner being deactivated changes nothing (owner's decision); no member check by design.

## Consumer census at pickup

`GroupFundService.getState`, `buildState` and every caller of the extracted mapping stay compatible (list them); no existing DTO changes.

## Out of scope

Fund tasks, history, any write.

## Tests

Spock for the mapping (no caller flags, the disabled and not-set-up shapes); `GroupExternalFundIntegrationTest` through the real chain: valid key 200, no key or wrong key 401, a user Bearer 401, inactive group 404, the body carries no personal data; mutation-check. SERVER release-note line.
