# CLIENT-SESSION-83 · Board and ranking labels say "Players" and "Pairs", not "Single"

**Status:** `DONE` (2026-12-22)
**Type:** Enhancement (copy only; no contract change)
**Depends on:** none (paired with SESSION-107's "Naming" note, session backlog; may ship before or after it)
**Filed:** 2026-12-21, owner, while reading the statistics storage for SESSION-107: the server's `SINGLE` kind means one player as the ranked subject, any game format (a `SINGLE` board counts doubles games too), but the client shows it as "Single" / "Đơn" / "Cá nhân", which reads as 1 v 1 games and clashes with badminton's "singles".

**What it does.** The words shown for the `SINGLE` and `PARTNER` kinds change to say who is ranked: "Players" (or "Player") and "Pairs" (or "Pair") in English, and a Vietnamese equivalent the owner approves at pickup. Only the visible text changes: the values `SINGLE` and `PARTNER` stay in the API, the `kind` query parameter, the `LeaderboardKind` type and the stories. Where the screens show it today (checked 2026-12-21):
- `statistics.json` (en and vi): `board.single` (`KindPills`, `RankingRulePopup`), `group.seasons.rule.single` (`SeasonRuleSummary`) and the other `single` keys near line 221 and 358. **The two vi files disagree today** ("Cá nhân" at line 221, "Đơn" at line 358): pick one word and use it everywhere.
- `groups.json` (en and vi): `settings.ranking.kind.SINGLE` (group ranking settings title and the `settingsErrors.ts` message).

**To decide at pickup.** The Vietnamese words for "Players" and "Pairs"; whether a short hint ("every ranked game, singles and doubles") belongs under the pills; whether a screen that lists a player's `counters` (the statistics tab) needs the same wording. Grep the whole `client/src/locales` and `client/e2e` for any other "Single" or "Đơn" that means this kind before closing (the three files above were found with `grep` on `"single"` keys only).

**Decisions (owner, 2026-12-22, at pickup).** English: "Players" for the pills and the season rule, "Player" for the singular title in the group ranking settings; the pair side stays "Pairs" / "Pair". Vietnamese: "Người chơi" for Players (the board table already uses it for the player column); **"Đôi" for every pair label** (pills, board column, season rule, group ranking settings), replacing the mixed "Cặp đôi", "Cặp" and "Đôi" ("Cặp" and "Cặp đôi" are no longer used for this kind). No hint under the pills; the statistics tab's `counters` does not use these labels and stays as it is.

**Out of scope:** renaming the stored `SINGLE` or `PARTNER` values or the API (a separate server and client ticket if ever wanted; `PLAYER` and `PAIR` would be the pair, `PERSONAL` collides with the `personal` statistics node); the sport's own wording for a 1 v 1 game.

**Tests:** the locale-parity test (en and vi have the same keys), the Vitest for `KindPills`, `RankingRulePopup` and `SeasonRuleSummary` updated to the new text, and the Playwright flows or baselines that read the pill text (a visual baseline may change: regenerate with `/updatebaseline` after CI, not locally). A mutation check on one label.

## Implementation summary (2026-12-22)

**Design (approved plan):** copy only, no code, type, API or value change. Five locale keys, en and vi, in the files the ticket named, plus the two vi pair words the owner asked to unify.

| Key | en | vi |
|---|---|---|
| `statistics.board.single` (pills, "Ranked by (…)" title) | Single → Players | Đơn → Người chơi |
| `statistics.board.pairs` | Pairs | Cặp đôi → Đôi |
| `statistics.group.seasons.rule.single` (season rule) | Single → Players | Cá nhân → Người chơi |
| `groups.settings.ranking.kind.SINGLE` ("Ranking · {kind}", the "used by the {kind} ranking rule" error) | Single → Player | Cá nhân → Người chơi |

**Decisions (owner):** "Đôi" for every pair label on the boards; "Người chơi" for Players; no hint under the pills. **Left as they were, on purpose:** `statistics.groups.pairs` / `pair` ("Cặp đấu" / "Cặp", the pair table of the profile Statistics tab and the group member detail, a different table), `board.pair` ("Cặp", the board's pair row label), the `accountSettings` "Cá nhân" (personal), and the `SINGLE` / `PARTNER` values.

**Built:** the four locale files; Vitest texts updated in `KindPills`, `RankingRulePopup`, `GroupLeaderboard`, `SeasonRuleSummary`, `SeasonForm`, `GroupStatsConfigSections` and `SettingsPart`; a new Vietnamese case in `KindPills.test` (Người chơi and Đôi, no Đơn); the e2e texts in `group-season-statistics`, `group-seasons`, `group-stats-config`, `home-feed-journey` and `shared-links`; the quoted labels in `E2E_OVERVIEW.md`.

**Verification:** `tsc -b` and eslint on the touched folders clean. Vitest over `leaderboard`, `groups/seasons`, `groups/sessionConfig`, `locales` and `app`: 73 files, 673 tests passed. Mutation: the English pill label put back to "Single" fails `KindPills.test` and `RankingRulePopup.test`.

**E2E:** affected specs (`group-season-statistics`, `group-seasons`, `group-stats-config`, `home-feed-journey`, `shared-links`, `leaderboard`): 25 passed (`--workers=1`); full e2e: CI. "Players" did not clash with the session pages' "Players" listbox and region (different pages).

**Visual-regression expectation:** baselines `group-leaderboard-375/768/1280.png` and `profile-place-board-375/768/1280.png` change (the first pill reads "Players", a little wider), recorded in `BASELINE-UPDATE-9`; every other baseline must come back byte-identical. Visual regression was not run here.

**Not done / notes:** `GroupStatsListPart.test` and its story pass a ready-made error string, so they keep the old sentence (it is a prop, not read from the locale). The Vietnamese board uses "Đôi" for the kind and "Cặp" for the single pair row, as the owner left it.
