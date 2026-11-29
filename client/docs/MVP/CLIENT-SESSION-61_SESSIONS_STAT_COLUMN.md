# CLIENT-SESSION-61 · The `sessions` stat in the catalog (label, single-only flag)

**Status:** `DONE` (2026-11-29)
**Type:** Enhancement · **Depends on:** SESSION-82 (session backlog), CLIENT-SESSION-41
**Filed:** 2026-11-26 with SESSION-82. The client mirrors the stats catalog in `record-ui-v1.json` (`statIds`); the server test `StatsCatalogSpec` fails when the two differ, so this ships in the same change as SESSION-82.

Add `sessions` to the client's catalog mirror with its global id (the next after the current eight, the same number the server uses), the **single-only flag** (the pair and partner statistics tables and the leaderboard's pair board must not offer the column), and its en/vi label ("Sessions played" / "Số buổi đã chơi"). Any stats or board table that lists a sport's columns shows it for singles and hides it for pairs. An I18N-4 row is not needed (no new error shown). A rule error with the new reason `STAT_NOT_FOR_KIND` is admin or group-settings only; if CLIENT-SESSION-42's group-rule editor is built, it needs the en/vi text for it.

**Out of scope:** seasons (SESSION-55).

**Tests:** Vitest for the catalog mirror and the pair table hiding the column.

## Scope change 2026-11-26 (owner, at the pickup of SESSION-82)

The `sessions` stat carries a config in the sport's schema: what counts a session for a player, `joined` (default), `atLeast1Game`, or both with AND or OR. The client mirror and any schema editor or schema validation on the client must accept that config; the exact shape is fixed by SESSION-82's design and written here when it is.

Also (found in the exploration of SESSION-82, 2026-11-26): the client's result dialog scoreboard builds its columns from the same `record.scoreboard.columns` list and shows one session's games, where a `sessions` column has no meaning. Keep `sessions` (and any single-only, history-only stat) out of that scoreboard, and add the `errors:codes` entry (en and vi) for the new reason `STAT_NOT_FOR_KIND` of `SESSION_RANKING_SORT_INVALID` / `SESSION_RANKING_REQUIRE_INVALID`.

## Delta 2026-11-27 (SESSION-82 built)

The catalog mirror shipped with SESSION-82 because the server's `StatsCatalogSpec` reads `record-ui-v1.json`: `sessions` is in `COMPETITIVE.scoreboard.columns` and `statIds` (9), a new `scoreboard.historyOnly` list marks it, and `recordSchema.ts` drops history-only keys from a session's scoreboard columns (Vitest case in `recordSchema.test.ts`). **Still to do here:** the en/vi labels ("Sessions played" / "Số buổi đã chơi") wherever the statistics screens name a stat, the `sessions` config in any client schema editor, and the `STAT_NOT_FOR_KIND` reason copy if a screen ever shows rule errors (admin API only today).

## Chain update 2026-11-28 (UI chain CLIENT-SESSION-63)
**Chain position 4.** The dependency on CLIENT-SESSION-41 is **dropped**: the catalog mirror (the `sessions` id, the single-only flag, the en and vi label) is a data change that needs no screen, and it must land before the first screen that shows a column. The test that a pair or partner table hides the column moves into CLIENT-SESSION-41 (the first table). Next: CLIENT-SESSION-54.

## Scope change (owner, 2026-11-29, at the pickup)
- **Label:** the stat's label is the short **"Sessions"** (vi "Số buổi"), like the other short column labels, not "Sessions played" (the design references use "Sessions").
- **`STAT_NOT_FOR_KIND` and the ranking-rule error copy** (`SESSION_RANKING_SORT_INVALID`, `SESSION_RANKING_REQUIRE_INVALID`, their `reason`s) are **left to CLIENT-SESSION-66** (the rule editor is the only screen that shows them).
- **Helper:** a shared `shared/lib/statsCatalog.ts` (`isSingleOnlyStat`, a columns filter for a pair or partner entry, `statColumnLabel`).
- **Naming (owner question):** the helper does not take a `PAIR` / `PARTNER` kind. The server has two different things: a board's `kind` is `SINGLE` or `PARTNER` only (a "PARTNER" board ranks pairs of players), and the statistics answers have a `pairs` list (the sport's `TEAM` groupings, the whole team) or a `partners` list (the `PARTNER` groupings, one teammate each), one of them per sport. For this ticket all non-single entries behave the same (no `sessions`), so the helper takes `'player' | 'combo'`.

## Summary (closed 2026-11-29)

**The approved plan, restated.** The catalog mirror already had the ninth stat (`sessions`, id 9, in `columns` and `historyOnly`, shipped with SESSION-82). This ticket adds what was missing: the **single-only flag** in the mirror, the **label**, and one **shared place** that answers "what is this stat" so the statistics tables (CLIENT-SESSION-41, 65) and the boards (42) never decide it again.

**What was built** (`client/`):
- `features/session/recordSchema/record-ui-v1.json`: a new `COMPETITIVE.scoreboard.singleOnly: ["sessions"]`, next to `historyOnly`. It is a fact about the stat (the server keeps it in its Java `StatsCatalog`), not a per-sport setting.
- `shared/lib/statsCatalog.ts`: `STAT_KEYS`, `STAT_IDS`, `isSingleOnlyStat(key)`, `columnsFor(columns, 'player' | 'combo')` (keeps the order, drops the single-only stats for a combo, returns a new list) and `statColumnLabel(key)` (`session:result.scoreboard.columns.<key>`, the key itself for an unknown stat).
- Labels: `session:result.scoreboard.columns.sessions` = "Sessions" / "Số buổi" (owner chose the short label; the Vietnamese wording is the assistant's suggestion and the owner may change it).
- Tests: `statsCatalog.test.ts` (7).

**Naming decision (owner question).** The helper's subject is `'player' | 'combo'`, not the server's names. A board's `kind` is `SINGLE` or `PARTNER` (a PARTNER board ranks pairs), and the statistics answers carry a `pairs` list (the sport's TEAM groupings) or a `partners` list (PARTNER groupings, one teammate each), one of them per sport; for this ticket every non-single entry behaves the same.

**How the server does it (for the record).** `StatsCatalog.Stat.singleOnly`; the engine counts a combo with `collectedForCombos` (no `sessions`); the statistics answers use `StatisticsSchema.forCombos()` for every `pairs` and `partners` list; `RankingRules` refuses a single-only stat on a non-SINGLE board with the reason `STAT_NOT_FOR_KIND`. The server never reads the client's `singleOnly` (`StatsCatalogSpec` compares only the columns and ids), so the client list is a second line of defence for client-built column lists.

**Divergences from the plan.** None in scope. Two notes: (1) the plan's "the `sessions` config in a schema editor" needed no code: the admin record-schema editor is a raw JSON box, and a test proves a schema with `record.scoreboard.config.sessions` still parses (equal to the same schema without it); (2) a first version of the locale edit round-tripped `session.json` through `JSON.parse`, which silently dropped duplicate keys (`monthYear`, `monthDay`) already in the file; it was reverted and the label added as a minimal text edit (diff: two added lines per file).

**Owner decisions recorded:** the label "Sessions"; `STAT_NOT_FOR_KIND` and the ranking-rule error copy stay with CLIENT-SESSION-66; the shared helper lives in `shared/lib`; a client-only check (no change to the server's `StatsCatalogSpec`).

**Tests and verification.**
- **Vitest (scoped):** `src/shared/lib`, `recordSchema.test.ts` and `src/features/session/components`: 72 files, 1,177 tests passed; `tsc -b` and `eslint` on the new files clean.
- **Mutation check (6 mutants, each killed, files restored):** a combo keeping every column; `isSingleOnlyStat` always false; a player's list filtered too; the label with no fallback for an unknown stat; the mirror without `singleOnly`; the vi label missing.
- **E2E:** scoped to `session-results.spec.ts` (the result scoreboard, the only screen that reads these labels and `historyOnly`): 2 passed with `--workers=1`. No new e2e (no screen shows the new label yet); the rest of the suite was not run.
- **Not run:** the full Vitest suite, `pnpm build`, Storybook. No real backend call (nothing here calls one).

**Consumer census.** A new optional list in the JSON mirror and a new module; `recordSchema.ts` (the mirror's only existing reader) is compatible as-is and is unchanged; `ResultScoreboard` still skips `sessions` through `historyOnly`. The users of the new helper are the tickets below.

**For the next tickets (Delta lines added there):** CLIENT-SESSION-41, 65 and 42 build their column lists with `columnsFor(columns, 'player' | 'combo')` and label them with `statColumnLabel`; the pair and partner tables of 41 carry the test that the `sessions` column is hidden.

**IT changes:** none (no backend or `server/` file).

**Visual-regression expectation:** no baselined surface touched. The new label is read by no screen yet (the result scoreboard skips `sessions`), no mock or token changed. No baseline change is expected and no `BASELINE-UPDATE-1` row was added. Visual regression was not run.

**Release notes:** none (no released screen changes).
