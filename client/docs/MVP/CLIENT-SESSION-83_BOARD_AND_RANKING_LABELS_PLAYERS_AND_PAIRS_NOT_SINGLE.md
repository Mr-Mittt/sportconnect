# CLIENT-SESSION-83 · Board and ranking labels say "Players" and "Pairs", not "Single"

**Status:** `TODO`
**Type:** Enhancement (copy only; no contract change)
**Depends on:** none (paired with SESSION-107's "Naming" note, session backlog; may ship before or after it)
**Filed:** 2026-12-21, owner, while reading the statistics storage for SESSION-107: the server's `SINGLE` kind means one player as the ranked subject, any game format (a `SINGLE` board counts doubles games too), but the client shows it as "Single" / "Đơn" / "Cá nhân", which reads as 1 v 1 games and clashes with badminton's "singles".

**What it does.** The words shown for the `SINGLE` and `PARTNER` kinds change to say who is ranked: "Players" (or "Player") and "Pairs" (or "Pair") in English, and a Vietnamese equivalent the owner approves at pickup. Only the visible text changes: the values `SINGLE` and `PARTNER` stay in the API, the `kind` query parameter, the `LeaderboardKind` type and the stories. Where the screens show it today (checked 2026-12-21):
- `statistics.json` (en and vi): `board.single` (`KindPills`, `RankingRulePopup`), `group.seasons.rule.single` (`SeasonRuleSummary`) and the other `single` keys near line 221 and 358. **The two vi files disagree today** ("Cá nhân" at line 221, "Đơn" at line 358): pick one word and use it everywhere.
- `groups.json` (en and vi): `settings.ranking.kind.SINGLE` (group ranking settings title and the `settingsErrors.ts` message).

**To decide at pickup.** The Vietnamese words for "Players" and "Pairs"; whether a short hint ("every ranked game, singles and doubles") belongs under the pills; whether a screen that lists a player's `counters` (the statistics tab) needs the same wording. Grep the whole `client/src/locales` and `client/e2e` for any other "Single" or "Đơn" that means this kind before closing (the three files above were found with `grep` on `"single"` keys only).

**Out of scope:** renaming the stored `SINGLE` or `PARTNER` values or the API (a separate server and client ticket if ever wanted; `PLAYER` and `PAIR` would be the pair, `PERSONAL` collides with the `personal` statistics node); the sport's own wording for a 1 v 1 game.

**Tests:** the locale-parity test (en and vi have the same keys), the Vitest for `KindPills`, `RankingRulePopup` and `SeasonRuleSummary` updated to the new text, and the Playwright flows or baselines that read the pill text (a visual baseline may change: regenerate with `/updatebaseline` after CI, not locally). A mutation check on one label.
