# Statistics: every jsonb structure

**Status:** reference for SESSION-53 (the engine), SESSION-73 (the read API), SESSION-54 (leaderboards) and the client tickets that show statistics. Written 2026-11-24, **reworked 2026-11-25** (owner: one config shared with the client, no defaults, a sport switch, the group head-to-head, no leaderboard writes by the engine). The code that reads and writes these shapes is `modules/session/session-impl/src/main/java/com/sportconnect/session/stats/` (`PlayerStatsDoc`, `GroupStatsDoc`, `GroupH2hDoc`, `StatsCounters`, `StatsGroupings`, `StatsHistory`, `StatsCatalog`, `StatisticsSchema`); `StatsDocsSpec` and `GroupH2hDocSpec` pin the keys named here. **A shape changes only together with this file and those specs.**

Design and reasons: `modules/session/docs/STATISTIC_RANKING_DESIGN.md`, revised by `modules/session/docs/STATISTICS_CONFIG_PAIRS_AND_H2H_DESIGN_DRAFT.md` (the decisions of 2026-11-25). The sport's side of the schema (`record.scoreboard`, `record.ranking`, `record.data.allowDraws`): `documentation/md/RECORD_SCHEMA_CONTRACT.md`. Background jobs that write these rows: `documentation/md/BACKGROUND_JOBS.md`.

## 0. Reading rules for any consumer

- **A missing key is zero, an empty map or an empty list.** A new player has no row until their first counted game; a row may have `groupings: {}`.
- **A stat the sport does not collect is absent.** The counters hold only the stats the sport's `record.scoreboard.columns` need (section 2): a sport that lists `games` and `wins` has no `losses` key at all, and "absent" there means "not collected", never "zero". (A collected stat no game has added to yet is written as `0`, so the two can be told apart.)
- **Ignore keys you do not know.** A new stat is added by changing the catalog and a sport's schema, with no migration.
- **Formulas are not stored.** `winRate`, `winDiff`, `scoreDiff` are computed from the stored counters with the catalog's formulas (`StatisticsSchema.valueOf`); a formula whose operands the sport does not collect has no value.
- **A node nothing was counted into is not written (owner, 2026-11-25).** A partner with no ranking game has no `ranked` node, a place entry with no grouping has no `groupings`, a group member with no grouping has no `groupings`. A reader treats a missing key as empty (the same rule as for an old shape), so a player with 300 partners and no ranking game does not carry 300 empty nodes (measured: 54 KB with them, 48 KB without).
- **A counters object is one short string (SESSION-81, owner 2026-11-25), see section 2**, not a map: the value of the stat with id `n` is in the `n`-th slot (`"7,4,3"` is 7 games, 4 wins, 3 losses). Ids elsewhere are numbers (`countryId`, `regionId`) or UUID strings (`userId`; the partner ids of a **player's** own row). **A group's rows name members by the group's permanent member number**, not by user id (sections 4 and 5).
- **`all` includes `ranked`.** `all` is every counted game; `ranked` is the subset that was a ranking game (proposed and confirmed by every player, SESSION-72). A normal game adds to `all` only; a ranking game adds to both.

## 1. Where the configuration lives: the sport's `result_schema` and `statistics_enabled`

The statistics config is part of the sport's `result_schema` jsonb (sport module), not a separate table, and the sport has one switch:

```json
"record": {
  "data": { "type": "COMPETITIVE", "allowDraws": false },
  "scoreboard": {
    "columns": ["games", "wins", "scoreFor", "scoreAgainst"],
    "groupBy": [ { "by": "PARTNER" } ]
  },
  "ranking": {
    "sort": [ { "by": "wins", "dir": "DESC" }, { "by": "games", "dir": "ASC" } ],
    "minGames": { "single": 0, "combo": 5 }
  }
}
```

| Key | Meaning | When the key is missing |
|---|---|---|
| `sports.statistics_enabled` | statistics and ranking on or off for the sport, together (column on `sports`, set by an admin) | off: the runner never picks the sport's sessions, ranking games cannot be proposed |
| `scoreboard.columns[]` | the stats the sport shows, chosen from the record type's catalog (`StatsCatalog`, the client's `record-ui-v1.json` list). The server collects exactly what they need. | **nothing is collected** (no defaults) |
| `scoreboard.groupBy[]` | the **one** dimension that gets counters of its own beside the totals: `{by: PARTNER}` (one set per teammate) or `{by: TEAM, size: n >= 2}` (one set per group of n players of one team). A list, the first usable entry is kept. | no grouping at all |
| `ranking.sort[]` | at most three keys of the catalog (`by`, `dir` `ASC` or `DESC`); a key also collects what it needs when the sport lists columns | no ranking order (no default) |
| `ranking.minGames` | games needed to be ranked: `single` for a player, `combo` for a team. **SESSION-54: no longer used**; who is listed is decided by the `require` preconditions of the server-only rule (section 7) | `0` and `5` |
| `data.allowDraws` | the sport's games can end in a draw (the head-to-head then keeps a draws number) | `false` |

The catalog for `COMPETITIVE`: counted `games`, `wins`, `losses`; summed `scoreFor`, `scoreAgainst`; formulas `winRate` (`wins/games`), `winDiff` (`wins-losses`), `scoreDiff` (`scoreFor-scoreAgainst`). Only the counted and summed stats are stored; a formula column makes its operands stored.

The server reads the schema leniently: an entry it cannot use (a column not in the catalog, a `TEAM` with a size below 2, an unknown dimension, a repeat) is dropped and never an error, so editing the schema can never stop a session from being counted. The first build's `record.statistics` block is **not read** any more.

## 2. The counters object

One shape, used everywhere a set of counters is stored (`StatsCounters.encode` and `decode`): **one string**, the value of the stat whose id is `n` in the `n`-th slot, slots separated by `,`, only the collected stats:

```json
"17,7,,312,340"
```

The ids are explicit, global and **append-only** (`StatsCatalog.ids()`; the client's `record-ui-v1.json` carries the same ones as `COMPETITIVE.scoreboard.statIds`, and `StatsCatalogSpec` fails when they differ): `games` 1, `wins` 2, `losses` 3, `scoreFor` 4, `scoreAgainst` 5, then the formulas (never stored) `winRate` 6, `winDiff` 7, `scoreDiff` 8. **`sessions` is 9 (SESSION-82, stored, single players only), so the slots 6 to 8 stay empty before it: `"7,4,,52,40,,,,12"`.** An id is never changed, reused or renumbered; a new stat takes the next number. The id is not the display order of the columns.

- **Empty slot** = not collected (or no value yet). The slots after the last value are cut, so a sport collecting `games` and `wins` stores `"17,7"`. **Nothing counted is `""`.**
- **A whole number** has no decimal part (`312`), a sum with a fraction keeps it (`15.5`), a negative sum keeps its sign (`-9`). The separator is `,` because `-` would clash with a minus sign.
- A reader skips a slot that is empty, not a number, or whose id has no stored stat (a formula id, or an id a newer version added); it never fails. The flat object of the first builds (`{"games": 17}`) is still read.
- (Measured with `pg_column_size`, 300 partners: 48 KB as objects with stat names, 30 KB as arrays, **18 KB as one string per partner**.)
- `games`, `wins`, `losses`: counts. A game whose outcome is unknown, or a draw, adds to `games` only. A collected count is written as `0` by a game that adds nothing to it (a loss adds `0` to `wins`), so "collected, none yet" (`0`) and "not collected" (empty slot) differ.
- `scoreFor`, `scoreAgainst`: sums of what each game gave the player. A sum no game has given yet is an empty slot, not `0`.
- Nothing else: no `draws` counter, no formula, no custom metric.

## 3. `user_sport_stats` (one row per user and sport)

Primary key `(user_id, sport_id)`; `version` (optimistic lock) and `updated_at` are plain columns. The jsonb columns:

### 3.1 `personal`

```json
{ "all": "<counters>", "ranked": "<counters>" }
```

The player's totals in the sport (the counters are the strings of section 2): every counted game (`all`) and the ranking games among them (`ranked`; empty until a ranking game is counted).

### 3.2 `groupings`

```json
{
  "PARTNER": { "<partnerUserId>": "<all>/<ranked>" }
}
```

Each entry is **one string**: the `all` counters, then `/` and the `ranked` counters; **nothing ranked is no `/` part** (`"7,3"` or `"7,3/2,1"`). For a sport grouped by team: `"TEAM": { "<memberIdA>,<memberIdB>": "<all>/<ranked>" }`. A player's own row keeps **user ids** as keys: their partners come from many groups, so a group's member number cannot name them. **One dimension at most**: the sport's `groupBy` keeps one grouping, so a row holds a second dimension only from before the sport's schema was edited.

- The first level is the `by` of the sport's `groupBy`. A dimension with no group yet is absent; a sport with no `groupBy` has `{}`.
- **`PARTNER`** key: the other player's user id. A player's own row never holds their own id. The counters are the games this player played **on the same team** as that partner. Games against a player are not counted. The same game is also in the partner's row, under this player (accepted duplication: pair statistics are personal data, owner 2026-11-25).
- **`TEAM`** key: the ids of the `size` players, **sorted as text and joined by commas** (so the same group has the same key whatever order a record lists them in). The key includes the owner of the row.
- Caps: a team with more than 100 other members gets no `PARTNER` entries; a team with more than 100 groups of `size` gets no `TEAM` entries.
- A grouping is a personal view. It is not a leaderboard entry: SESSION-54 builds any pair or team board.

### 3.3 `scopes`

```json
[
  {
    "scope": "REGION",              // or "COUNTRY"
    "countryId": 1,
    "regionId": 2,                  // null for a COUNTRY entry
    "counters": "<counters>",
    "groupings": { "PARTNER": { "<partnerUserId>": "<counters>" } },     // left out when empty
    "pairGames": { "<partnerUserId>": [9031, 9020] }                    // SESSION-107: REGION entries only, left out when empty
  }
]
```

The fields that identify a place (`scope`, `countryId`, `regionId`) stay plain jsonb on purpose: SESSION-54 may index or query them (finding every player at a region). Only the counters are strings.

- The player's **ranking games only**, counted at the **venue's** region and country (where the game was played, not where the player lives). A normal game adds nothing here.
- One `REGION` entry per region and one `COUNTRY` entry per country, created when the first ranking game is counted there. The `COUNTRY` entry is the sum of that country's `REGION` entries and of games at venues with a country but no region.
- Counters only: no `all` / `ranked` split, because everything here is ranked.
- **`pairGames` (SESSION-107, owner 2026-12-22):** a `REGION` entry also keeps, for each partner, the record ids of the **latest 10 ranking games** the player and that partner played at the region, **newest counted first** (a game counted later goes first, as in `history`; a record id already in the list is not added twice). The key is the partner's user id, the same as in `groupings.PARTNER`, and the list is written in the same step as the counters beside it, so "which region" is the venue as counted. Only a sport grouped by `PARTNER` has partner keys: a `TEAM`-grouped sport, a 1 v 1 game, a normal game and a venue with no region store nothing, and a `COUNTRY` entry never has the key. The players' counters stay the source of the totals: a partner's `games` counter is the pair's total at that region, so a list shorter than it means older games (or games counted before the key existed; SESSION-77's rebuild fills those). A record deleted later leaves a dead id, which the read skips. Both players of a pair hold the list, each under the other. Readers that do not ask for it (`PlayerEntries`, `BoardScanner`, the scopes of `GET /api/stats/me`) never see it. **Size** (estimate of the JSON text, not measured on PostgreSQL): about 125 bytes per partner and region, so a player with 200 partners in each of 3 regions has about 30 KB of `scopes` without the key and about 97 KB with it.
- A venue with no country gets no entry at all; with a country but no region, only the `COUNTRY` entry. The job row's `result.notes` says so (section 6).

### 3.4 `history`

```json
[ "0-9031", "1-9027", "0-9019" ]
```

One string per counted game, `"<ranking>-<recordId>"`: `1` when it counted as a ranking game, `0` when not, then the record id. **Newest first, at most 500** (the oldest fall off). **There is no session id and no other detail**: a page of history reads the records by id from `session_records` (each row names its session) and then the sessions. The history is also the second guard against counting a record twice. The one place that knows this format is `StatsHistory`. (It was a list of `{recordId, sessionId, ranking}` objects, 36 KB for 500 entries; as strings it is 5 KB, measured with `pg_column_size`, and smaller than a list of numbers, which jsonb stores as `numeric`.)

## 4. `group_member_stats` (one row per group, user and sport)

Primary key `(group_id, user_id, sport_id)`; written only for the games of a **group** session (all of them, ranking or not).

### 4.1 `stats`

```json
{
  "counters":  "<counters>",
  "groupings": { "PARTNER": { "<partnerMemberNo>": "<counters>" } }      // left out when empty
}
```

The same shape as in section 3, with **no `all` / `ranked` split** (owner, 2026-11-25): this is every game of the group's sessions. **The keys are the group's permanent member numbers** (SESSION-81): a partner is `"3"`, a team the members' numbers sorted as numbers and joined by commas (`"3,7"`). The group module owns the numbers (`GroupMemberNumberService`, table `group_member_numbers`: unique inside the group, never reused, kept when a member leaves, allocated the first time they are asked for; members from before V107 were numbered in joined order). A reader turns a number back into a user id with one batch call (`getUserIdsByMemberNumbers`). Measured: 300 partners in a group member's row are 8 KB with small-integer keys and string counters (48 KB before).

### 4.1.1 `current_stats` and the reset (SESSION-105, V134)

`group_member_stats.current_stats` (jsonb, nullable) has **the same shape as `stats`** (counters and groupings, member numbers as keys) and holds only the games of sessions that ended (`COALESCE(scheduledEndAt, scheduledStart)`) on or after the group's reset date. `null` means nothing counted since the reset, or no reset. `stats` stays all-time and is never rewritten by a reset; `history` and `h2h` stay all-time too. `previous` is not stored (all-time minus `current`). `reset_token` (bigint) stamps the rows a recount has handled.

The group's reset itself is the row of `group_stats_reset` (one per group): `applied_at` (the instant `current_stats` reflects, null = no reset), `target_at` and `clearing` (what a running recount is moving to), `rebuild`, `state` (`READY`, `PENDING`, `FAILED`), `token`, `attempts`, `next_attempt_at` (also the recount's lease), `cursor_user`, `last_error`. With `applied_at` set, the group's member statistics (SESSION-73 reads) and its board (SESSION-54) read `current_stats`; the head-to-head reads stay all-time; while the state is not `READY` the reads answer `resetState` and no data.

### 4.2 `history`

Same pointers as section 3.4, capped at 500, for the group's games only.

## 5. `h2h`: a member's own head-to-head (a column of `group_member_stats` and `season_member_stats`)

SESSION-87 (owner, 2026-12-03). The head-to-head lives **in each member's own row**, in the jsonb column `h2h` (`NOT NULL DEFAULT '{}'`, V116) beside `stats` and `history`: every question about it is about one player or one pair, so each member's row holds their own view, and the statistics job writes it on the row it already locks for the member's counters. (V105 had made one group-wide document `group_stats`, and V112 `season_stats` for a season; both are dropped by V116, nothing was converted.) Written by the counting transaction for a **group session** (any sport, whatever its grouping), for each counted game of **two teams of one or two players** (a single, one against two, doubles); a game with a team of three or more adds nothing (it still counts everywhere else), and a game outside a group has no head-to-head. A season keeps the same column in its own member rows, counted through the same code.

```json
{
  "seq": 41,
  "opp":   { "7": [5, 2, 41], "9": [1, 1, 3, 30] },
  "pairs": { "14": { "7.9": [2, 1, 38] } }
}
```

- **The numbers are the group's permanent member numbers** (section 4.1), owned by the group module; the column holds no member dictionary and no user id.
- **`opp`**: the member against one opposing player, from **every** game of one or two a side (a doubles game adds one entry for each of the two opponents): `[wins, losses, seq]`, or `[wins, losses, draws, seq]` for a sport whose `record.data.allowDraws` is true (the length says which; an entry gains the draws number when the sport starts allowing draws). The numbers are **the member's own**: the first is their wins.
- **`pairs`** (doubles only): the member's **partner**, then the **opposing pair** as `"a.b"` (the smaller number first), then the same value as `opp`. A game of two against two adds one entry, to each of the four members' rows.
- **`seq`**: the member's running game number in this column; each entry's last number is the game number of the last game of that entry. It orders the entries when `pairs` passes its cap.
- **Cap**: at most **1,000** (partner, opposing pair) entries per member (an app limit the owner asked to have inventoried: C15); past it the entry with the smallest last `seq` (the least recently played) is dropped, and playing a pair again refreshes it. `opp` has one entry per opponent faced, so a member's row is bounded by the group's size. A member who faced 1,000 pairs and 20,000 players is under 1 MB of JSON (pinned by `MemberH2hDocSpec`).
- Only a game with a result is recorded (a `NONE` outcome adds nothing, a draw only when the sport allows draws).
- **Readers** (SESSION-76, four questions): pair against pair is `pairs[partner][pair]` of one member; a player against a player is `opp[number]` of one member; a pair against every opposing pair is `pairs[partner]`; a player against every opponent is `opp`. Each is one row lookup by primary key. **A reader of the statistics never loads this column** (nor `history`): the list, the member detail and the leaderboard build select `MemberStatsView` (user id, `stats`, change time) only, see section 10.
- **Rebuild**: a session counted before V116 has no entry here; the SESSION-77 rebuild fills the column for past games, nothing else does.

## 6. `session_stats_jobs.result` (one row per counted session)

```json
{
  "counted": [ "1-9012", "0-9013" ],
  "ignored": [ "9014:SCORES_EQUAL" ],
  "notes":   [ "NO_VENUE_REGION" ]
}
```

- `counted`: one entry per game that was counted, in the history's format `"<ranking>-<recordId>"` (section 3.4): whether it counted as a ranking game and its record id. A rebuild or an operator reads from here why a game is, or is not, in a region or country counter.
- `ignored`: one entry per record that was read and not counted, `"<recordId>:<REASON>"`, the reason being: the reader's invalid reasons (`SCORE_*`, `DUPLICATE_PLAYER`, ...) or `SCORES_EQUAL` (equal scores in a sport that allows no draws; a game with no score is not ignored, the first team wins it), `PLAYER_NOT_MEMBER` (SESSION-94, a group session: a named player who has not joined is not a group member when counting), `PLAYER_NOT_JOINED` (standalone: a named player is no longer `JOINED`), `ALREADY_COUNTED` (a history pointer exists), and (SESSION-88, from the record's stored ranked-game status) `PREPARED` (a ranked game still waiting for confirmation is not counted) or `VERIFIED_NO_SCORE` (confirmed by everyone but never scored). A `PROPOSED` game counts as a normal game, and a `VERIFIED` game counts as a ranking game when it is rankable (a ranked game can never have unequal sides: preparing or editing one into them is refused; a VERIFIED game that is still not rankable for another reason counts as a normal game).
- `notes`: things an operator should know: `NO_RECORDS`, `NO_VENUE_COUNTRY`, `NO_VENUE_REGION`, `NO_RESULT_SCHEMA`, `NO_READER`, `SESSION_NOT_COMPLETED`, and **`STATISTICS_NOT_CONFIGURED`** (the sport's schema lists no usable `scoreboard.columns`: the session is `SKIPPED` for good; adding columns later does not recount it, SESSION-77 does).
- `g` and `p` (SESSION-105): `g` is the group id whose member rows this count wrote, or `0` for a group session counted while the group's switch was off (its rows got nothing); absent for a standalone session and for every session counted before SESSION-105, which the leaderboard-reset recount **assumes was counted** (SESSION-106 is the clean-up). `p` lists the user ids the group's `sessions` rule gave +1 in the group rows (absent: none).
- `sessions` (SESSION-82): the number of players counted for the session itself in the `sessions` stat (absent or 0 for a sport that does not collect it); a session with only those is `DONE`, and a revived row with `sessions` above 0 counts none again.
- Also on the row (plain columns): `status` (`RUNNING`, `DONE`, `SKIPPED`, `RETRY`, `FAILED`), `attempts`, `next_attempt_at`, `claimed_at`, `last_error`, `counted` and `ignored` (the counts), `finished_at`.
- A sport whose statistics are switched off has **no job row**: the runner does not pick its sessions, and a row claimed just before the switch was turned off is deleted by the processor, so switching the sport on later counts the session.

## 7. Leaderboards (SESSION-54, V108): `leaderboard_entry`, `stat_board_changes`, `sport_ranking_rules`, `stat_board_runs`

Design and the whole discussion: `modules/session/docs/SESSION-54_LEADERBOARD_STORAGE_DESIGN.md`. The only code that reads or writes a tree is `BoardTree`, a sort list `SortList`; the tables are session-owned, no foreign keys.

**`SINGLE` and `PARTNER` name the subject of a board, one player or a pair, not the game format** (a `SINGLE` board counts every ranking game a player has at the place, doubles included; `personal` is a different thing, the player's all-time totals with normal games). The client shows these kinds as "Players" and "Pairs" (CLIENT-SESSION-83).

**`leaderboard_entry` is one row per board**, key `(sport_id, scope_type, scope_id, kind)`: `scope_type` `GROUP` + group id, `REGION` + region id or `COUNTRY` + country id; `kind` `SINGLE` (a player) or `PARTNER` (a pair). `tree` is the whole ranked board (jsonb), `entries` how many subjects it holds, `rules_version` the version of the rule row it was built with, `computed_at` when it was published.

```json
{ "v": 1, "sort": [ {"key":"wins","dir":"DESC"}, {"key":"games","dir":"ASC"} ], "require": [], "n": 3,
  "t": [ ["10", [ ["11", ["<A>,<B>~1", "<A>,<C>~3", "<C>,<D>~1"]] ]] ] }
```

- **`t` has one level per sort key.** A node is a `[key, child]` pair, an **array and not an object** (jsonb reorders object keys), the nodes of a level are **already in rank order**, and the last level's child lists the subjects that have exactly those values. `key` is the value rounded to 4 decimals as a plain decimal (`"0.6667"`, `"10"`), or `"n"` for no value, which ranks last in either direction. `sort` is the sort list and `require` the preconditions the tree was built with.
- **The rank is derived, not stored:** 1 plus the number of entries in the better nodes; the entries of a leaf tie and share the rank of its first place. Counters are not stored either: the path carries the values the board is sorted by, so a page can show only stats that are in the sort list.
- **A subject** is written `subject~prevRank`: the rank it had in the previous build (also across a rule change), or just `subject` when it was not on the board then. **A season board (section 12) adds a third part, `subject~prevRank~initRank`** (`subject~~initRank` with no previous rank): the rank the subject had on the group's board when the season started. **Region and country boards name a player by user id and a pair by the two ids sorted as text and joined by a comma; a group board names a member by the group's member number (SESSION-81) and a pair by the two numbers sorted as numbers.**
- **A country's `PARTNER` tree is the merge of its region trees** (`CountryMerge`): a pair that played in several regions counts at its best region only (its games are not added up, owner 2026-11-26), and the tree keeps at most `app.stats.ranking.country-slots-per-region` (1,000) entries for each region tree merged. A country's `SINGLE` tree is built from the players' aggregated `COUNTRY` entries and is not capped. A region tree is never capped.
- **Size** (estimate, not measured on PostgreSQL): about 75 to 100 bytes an entry; 60,000 entries is about 6 MB.

**`stat_board_changes`** (`id` generated and ever-increasing, `sport_id`, `scope_type`, `scope_id`, `user_id`, `created_at`): append-only. The statistics engine inserts one row per player and board (group, region, country) a counted session touched, in the counting transaction. The ranking job takes a board's highest `id` as its **cutoff**, rebuilds the players with a row up to it and deletes the rows up to it (`id <= cutoff`), so a game counted during the run keeps its row for the next one. A row says only who changed.

**`sport_ranking_rules`** (`sport_id`, `scope_type` `SPORT` default with `scope_id` 0 | `COUNTRY` | `GROUP`, `scope_id`, `kind`, `sort` jsonb, `conditions` jsonb, `version`, `updated_by`, `updated_at`): server-only, set by an ADMIN (`RankingRuleController`). `sort` is `[{"key":"wins","dir":"DESC"}, {"sum":{"wins":3,"games":1},"dir":"DESC"}]`, at most four keys, a key a catalog stat or a weighted sum of catalog stats, each with its own `ASC` or `DESC`; every stat must be one the sport collects. **`conditions`** (the request's `require`) are the **preconditions** a player or pair must all meet to be listed: `[{"key":"games","op":">=","value":5}, {"key":"wins","op":">=","value":2}]`, each a catalog stat the sport collects (a formula such as `winRate` too), an operator among `>=`, `>`, `<=`, `<`, `=` and a number, at most six; an empty list lists everyone who has played, and a key with no value (a win rate with no games) fails its condition. They decide who is on the board, never the order. A board takes the most specific row (group, then country, then sport; **a group board has no country yet, owner 2026-11-26: the group's country is handled later, so it uses the group's own row or the sport's**); no row, no board of that kind. `version` goes up on every save; a board built with another sort list or other preconditions than the row's is rebuilt whole.

**`stat_board_runs`** (V104 + V108): one small row per board: `dirty`, `dirty_at`, `status` (`IDLE`, `RUNNING` claimed, `FAILED`), `claimed_at`, `computed_at`, `country_id` (a region board's country, a country board's own id), `rules_version`, `full_rebuild` (a rule changed), `last_error`, `next_attempt_at` (a failed board's retry time). The engine sets `dirty` and `country_id`; the ranking job claims, publishes and clears them (the flag is cleared only if `dirty_at` is still the value the run read).

## 8. Worked example: a badminton player in two regions

The sport: columns `games` and `wins`, `groupBy` `PARTNER`. Player A has played 17 ranking games, 7 at venues in region 1 (3 won) and 10 in region 2 (4 won), both regions in country 1. Games with B were all in region 1. The row in `user_sport_stats` (the counters are the strings of section 2: games, then wins):

```json
personal:  { "all": "17,7", "ranked": "17,7" }
groupings: { "PARTNER": { "<B>": "7,3/7,3" } }
scopes: [
  { "scope": "REGION",  "countryId": 1, "regionId": 1,    "counters": "7,3",  "groupings": { "PARTNER": { "<B>": "7,3" } } },
  { "scope": "REGION",  "countryId": 1, "regionId": 2,    "counters": "10,4" },
  { "scope": "COUNTRY", "countryId": 1, "regionId": null, "counters": "17,7", "groupings": { "PARTNER": { "<B>": "7,3" } } }
]
history: [ "1-9031", "1-9027", ... 17 entries, newest first ]
```

If some of the 17 had been normal games, they would be in `personal.all` and `groupings.*.all` but not in `ranked` and not in `scopes`. In A's `group_member_stats.h2h`, with B (numbers 1 and 2) against X and Y (3 and 4), after three games of which A and B won two, is `"pairs": { "2": { "3.4": [2, 1, 3] } }` and `"opp": { "3": [2, 1, 3], "4": [2, 1, 3] }`.

## 9. What the read API returns (SESSION-73)

The client never reads the tables above. It reads four endpoints, which show the stored numbers through the sport's config (section 1). All four need a signed-in, active account. They are read-only.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/stats/me?sportId=&page=&size=` | the caller | their statistics in the sport |
| `GET /api/stats/me/games?sportId=&cursor=&size=` | the caller | a page of their counted games, newest first |
| `GET /api/sessions/group/{groupId}/stats?page=&size=` | a member of the group | one totals row per member |
| `GET /api/sessions/group/{groupId}/stats/members/{userId}?page=&size=` | a member of the group | one member's totals and their pairs or partners (the sport's one grouping) |
| `GET /api/stats/players/{userId}/region-games?sportId=&regionId=&partnerId=` (SESSION-107, section 9.8) | any signed-in user | the latest ranking games of a player and a partner at one region |

- The personal endpoints need `sportId` (a missing one is 400; a missing or deactivated sport is 404 `SPORT_NOT_FOUND`). **The group endpoints take no `sportId`: a group has one sport, and its statistics are that sport's.** A group with no sport is 400 `SESSION_SPORT_REQUIRED` (after the member gate). Every answer carries the `sportId` it used.
- A non-member, and a group that does not exist or is inactive, get the same 403 `SESSION_GROUP_MEMBER_REQUIRED` on both group endpoints, before anything else is read.
- **While the sport's `statistics_enabled` switch is off, nothing is shown**: `columns` is empty, every `values` map is empty and there are no pairs or partners (the stored rows are kept; switching it on shows them again). The `games` history is still readable.

### 9.1 Columns and values (common to all four)

`columns` is the sport's `record.scoreboard.columns`: a list of catalog keys (`StatsCatalog`) in the sport's order, an unknown or repeated key dropped. Every `values` map is keyed by those keys.

```json
"columns": ["games", "wins", "scoreFor", "winRate"]
```

- **The label of a column, and whether it is a count, a sum or a formula, is the client's**: the catalog is the one list the client's `record-ui-v1.json` also holds, so the key is enough (en and vi label per key).
- A value is a number, or `null` where there is none: a stat no game has given yet (**a player with no counted game has `null` everywhere, not zeros**; a collected count is written from the first counted game on) or a formula with no value (a division by zero).

### 9.2 `GET /api/stats/me`

```json
{
  "sportId": 1,
  "columns": [ ... ],
  "totals": { "all": { "games": 3, "wins": 2 }, "ranked": { ... }, "normal": { ... } },
  "pairs":    [ { "players": [ {id, fullName, avatarUrl}, {id, fullName, avatarUrl} ], "values": { "all": {..}, "ranked": {..}, "normal": {..} } } ],
  "pairsTotal": 1,
  "partners": [ { "players": [ {id, fullName, avatarUrl} ], "values": { "all": {..}, "ranked": {..}, "normal": {..} } } ],
  "partnersTotal": 1,
  "scopes":   [ { "scope": "REGION", "countryId": 1, "regionId": 11, "values": { ... } } ],
  "asOf": "2026-11-24T05:31:00Z"
}
```

- `normal` is `all` minus `ranked`: every stored stat (counts and sums) subtracts, never below zero, and formulas are **computed on the difference**, never subtracted (a win rate cannot be).
- A sport has **one grouping only**, so exactly one of `pairs` and `partners` is filled, and both are empty when the sport has no `record.scoreboard.groupBy` (missing means no grouping at all). What is shown follows the sport's **current** config, not what is stored. `pairs`: the `TEAM` groupings, the asking player included in `players`; `partners`: the `PARTNER` groupings, one teammate each (badminton). Most games first (by `all`).
- **Paged:** `page` (from 0, default 0) and `size` (1 to 50, default 20; anything else is 400) cut the one filled list; `pairsTotal` and `partnersTotal` say how many the player has in all. A page past the end is empty. Names are looked up for the page only. The totals and `scopes` are the same on every page.
- `scopes`: the ranking games per place, `COUNTRY` and `REGION` entries, most games first. **Ids only** (the client resolves names from `/api/reference`); `regionId` is `null` for a `COUNTRY`; `values` is ranking games only.
- `asOf` is when this player's row was last updated, `null` for a player with no counted game. Such a player gets `null` values and empty lists, not a 404.
- Names come from the display lookup, so a deactivated partner keeps their real name; an id the lookup does not know has `fullName: null`.

### 9.3 `GET /api/stats/me/games`

```json
{
  "games": [
    { "recordId": 9012, "sessionId": 457, "title": "Monday night", "playedAt": "2026-11-20T10:00:00Z",
      "ranking": true, "outcome": "WIN",
      "teams": [ { "players": [ {id, fullName, avatarUrl}, ... ], "scores": [21] },
                 { "players": [ ... ], "scores": [15] } ] }
  ],
  "nextCursor": 9011
}
```

- Newest first, from the player's history pointers (the latest 500 counted games). `size` is 1 to 50 (default 20; anything else is 400).
- **Paging:** send the previous page's `nextCursor` as `cursor`; it is `null` on the last page. The cursor is the **last record id** of the page, not an offset, so a game counted between two pages is never repeated or skipped. A cursor no longer in the 500 pointers gives an empty last page.
- `ranking` is the mark the engine recorded. `outcome` is `WIN`, `LOSS` or `DRAW` for the asking player, `null` when the sport's current schema can no longer read the record. `scores` has one entry per score slot (`null` for an empty slot). `title` is `null` when the session has none.
- A pointer whose record or session is gone is skipped, so a page can hold **fewer than `size` games** and still have a `nextCursor`.

### 9.4 `GET /api/sessions/group/{groupId}/stats`

```json
{
  "sportId": 1,
  "columns": [ ... ],
  "members": { "content": [ { "member": {id, fullName, avatarUrl}, "values": { "games": 3, "wins": 2 } } ],
               "totalElements": 4, "totalPages": 1, "number": 0, "size": 20 },
  "asOf": "2026-11-24T05:31:00Z"
}
```

- One row per **current, active** member who has a row: the totals over **all** the group's games (a group row has no `all`/`ranked` split). **Totals only**: a member's pairs or partners are 9.5.
- Most games first, then most wins (0 when the sport does not collect wins), then user id. A member who left the group or whose account is deactivated is not listed. Paged by member (`page`, `size` 1 to 50 default 20, a larger size is cut to 50).
- `asOf` is the newest update among **all** the listed members, `null` when the list is empty. Ranks are not here (SESSION-54).

### 9.5 `GET /api/sessions/group/{groupId}/stats/members/{userId}`

```json
{
  "sportId": 1,
  "columns": [ ... ],
  "member": {id, fullName, avatarUrl},
  "totals": { "games": 6, "wins": 4 },
  "pairs": [ { "players": [ {id, fullName, avatarUrl}, {id, fullName, avatarUrl} ], "values": { "games": 5, "wins": 3 } } ],
  "pairsTotal": 1,
  "partners": [ { "players": [ {id, fullName, avatarUrl} ], "values": { "games": 5, "wins": 3 } } ],
  "partnersTotal": 1,
  "asOf": "2026-11-24T05:31:00Z"
}
```

- Any member of the group may open any member's detail. **The member asked about is not checked**: one who left the group or was deactivated is still shown (the group's history; the name comes from the display lookup). A member with no row gets `null` values, empty lists and `asOf: null`.
- Exactly one of `pairs` and `partners` is filled (both are empty for a sport with no `groupBy`), most games first, **paged like 9.2** (`page`, `size`; the totals say how many there are), each entry with the one map of values (a group has no ranking split).
- SESSION-74's privacy setting for personal and pair statistics will also gate this endpoint.

### 9.6 The leaderboards (SESSION-54 slice B)

| Endpoint | Who | What |
|---|---|---|
| `GET /api/sessions/group/{groupId}/leaderboard?kind=&cursor=&size=` | a member of the group | a page of the group's board (the sport is the group's, as in 9.4) |
| `GET /api/leaderboards/regions/{regionId}?sportId=&kind=&cursor=&size=` | any signed-in user | a page of the region's board |
| `GET /api/leaderboards/countries/{countryId}?sportId=&kind=&cursor=&size=` | any signed-in user | a page of the country's board |
| `POST /api/sessions/group/{groupId}/leaderboard/refresh` | group owner or admin | builds the group's board now; 200 `{rankedAt, nextRefreshAt}`, 429 `SESSION_RANKING_COOLDOWN` (`retryAfterSeconds`), 409 `SESSION_RANKING_IN_PROGRESS` or `SESSION_GROUP_STATISTICS_OFF` |
| `GET / PUT / DELETE /api/sessions/group/{groupId}/leaderboard/rules` | GET any member; PUT, DELETE group owner or admin | the group's own sort list (`kind`, `sort`, `require`; `scopeType` and `scopeId` are ignored: the rule is this group's); `DELETE ?kind=` |

- **Answer** (`LeaderboardResponse`): `sportId`, `scopeType`, `scopeId`, `kind`, `sort` (the board's own sort list as it was built, so the client knows what `values` are), `total` (entries on the board before anyone is hidden), `entries`, `me`, `nextCursor`, `rankedAt`. An entry is `{rank, prevRank, players, values}`: `rank` is the competition rank (equal entries share it, so ranks skip: 1, 1, 3), `prevRank` the rank in the build before (null when not listed then), `players` one player (`SINGLE`) or two (`PARTNER`) as `{id, fullName, avatarUrl}`, `values` the sort values in the sort list's order (null where there is none). **A page can only show stats that are in the sort list**: the tree holds nothing else.
- **`kind`** is `SINGLE` (default) or `PARTNER`; anything else is 400 `SESSION_RANKING_KIND_INVALID`. **Paging is by cursor**: send the previous `nextCursor` (a position in the board, not a page number) because the number of hidden entries on a page is not known in advance; `size` 1 to 50 (default 20). One request looks at most 2,000 entries ahead, so `entries` can be shorter than `size` while `nextCursor` is still set.
- **Who is shown:** a deactivated player on any board, a member who left on a group board, and a pair when either player is not shown, are skipped at read time (the board is unchanged: the next build drops them). `me` is the caller's best entry anywhere on the board (the best pair among those they are in), or null. `rank` is never recomputed at read time, so a hidden entry leaves a gap.
- **A board never built** (no rule, no ranking game yet, or the nightly run has not reached it) is an empty answer (`entries` empty, `rankedAt` null), not an error. **A sport whose statistics switch is off is 404 `SPORT_NOT_FOUND`** (on the boards and on the refresh), as for an unknown sport. A group board stays readable while the **group's** switch is off: what was ranked before stays (the engine and the job skip such a group).
- The boards are read from an in-memory copy of each tree (parsed once, valid while the board's `computed_at` is the stored one; `app.stats.ranking.read-cache-boards`, default 8 boards per instance).
- **Refresh:** one compare-and-set takes the board only when it was built at least the cooldown ago and nobody is building it, so two refreshes, or a refresh and the nightly run, never build it twice. It runs on the request thread (a group board is built from its members' rows), and **keeps the previous ranks of the last nightly build** (so "previous" keeps meaning "before the last nightly run"). Saving or deleting a group's own rule also asks the worker to rebuild that board now.

### 9.7 The head-to-head reads (SESSION-76)

Four reads per scope, all `GET`, members only (403 `SESSION_GROUP_MEMBER_REQUIRED`, one answer for a non-member and a missing group, checked first), reading **one member's `h2h` column** (section 5) by primary key and nothing else. The group's are under `/api/sessions/group/{groupId}/h2h/members/{userId}`, the season's under `/api/sessions/group/{groupId}/seasons/{seasonId}/h2h/members/{userId}` (the season's rows; 404 `SESSION_SEASON_NOT_FOUND` first). `{userId}` is the member whose row is read; **every answer is from that member's side**.

| Path (after `.../members/{userId}`) | Question | Answer |
|---|---|---|
| `/opponents?page&size` | the member against every opponent | `{sportId, player, items: [{opponent, record}], total}`, most games first, then most wins, then the lowest opponent member number; `page` from 0, `size` 1 to 50 (default 20; a bad one is a 400 on the group's reads, the season's clamp like its statistics) |
| `/opponents/{opponentId}` | the member against one player (all games of one or two players a side) | `{sportId, player, opponent, record}`; `record` is `null` when they never met |
| `/partners/{partnerId}/pairs?page&size` | the member and a partner against every opposing pair (doubles) | `{sportId, player, partner, items: [{opposing: [player, player], record}], total, capped}`, most games first, then most wins, then the pair's numbers (as numbers, not text) |
| `/partners/{partnerId}/pairs/{aId}/{bId}` | the member and a partner against one pair (either order of `aId` and `bId`) | `{sportId, player, partner, opposing: [player, player], record, capped}`; `record` is `null` when never met |

`record` is `{wins, losses, draws, games}`: `draws` is `null` unless the stored entry has the draws number (the sport allows draws), `games` is the sum. `capped` is true when the member's row holds its **1,000** partner and pair entries (section 5): the least recently played ones may have been dropped, so a missing pair is "not played, or older than the cap". A player is `{id, fullName, avatarUrl}` from the display lookup: a deactivated or departed player keeps their name.

- **The member asked about is not checked** (a member who left or was deactivated is read, as in 9.5). A member with no row (never played, or a season that did not count them), no number, or the sport's statistics switched off gets an **empty answer, never a 404**; a missing or deactivated sport is 404 `SPORT_NOT_FOUND`, a group with no sport 400 `SESSION_SPORT_REQUIRED`.
- **A read never allocates a member number** (`GroupMemberNumberService.findMemberNumbers`, a lookup that does not number anyone): the ids in the URL that have no number have met nobody. A player asked against themselves, or a pair that names the member, the partner or the same player twice, has no record.
- Only the page's numbers are turned back into users (one batch call) and named (one batch lookup); an entry whose number nobody has is left out of the page and still counted in `total`.
- "Best partners" and "the opponent a player loses to most" are not read endpoints (owner, 2026-12-03): the partners with games and wins are in 9.5 for a `PARTNER` sport, and a most-lost-to is derived by the client from `/opponents`.

### 9.8 `GET /api/stats/players/{userId}/region-games` (SESSION-107)

```json
{
  "sportId": 1, "regionId": 11, "playerId": "<uuid>", "partnerId": "<uuid>",
  "total": 7, "truncated": true,
  "games": [ { "recordId": 9031, "sessionId": 457, "title": "Monday night", "playedAt": "2026-11-20T10:00:00Z",
               "ranking": true, "outcome": "WIN", "teams": [ ... ] } ]
}
```

- **Any signed-in user** may read any player's pair (owner, 2026-12-22): there is no visibility setting until SESSION-74, which must then hide this read too. `sportId`, `regionId` and `partnerId` are required; `partnerId` equal to the player is 400.
- The games are the stored `pairGames` of the player's `REGION` entry for that partner (section 3.3): **at most 10, newest counted first**, shaped like section 9.3 (`ranking` is always `true`; `outcome` is the **listed player's**, read through the sport's current schema). The read selects only the `scopes` column of the player's row.
- `total` is the partner's `games` counter at that region, so it counts every ranking game the pair has there; `truncated` is `true` when the stored ids are fewer than `total` (older games, or games counted before the list existed).
- A stored id whose record or session is gone is skipped (fewer games than ids); `total` still counts it.
- An unknown region, a region the player has no entry for, a partner never played with, a team-grouped sport, a player with no row and a sport with statistics off all answer **200 with `total` 0 and no games**, so the read reveals nothing about who or what exists. A missing sport is 404 `SPORT_NOT_FOUND`.

## 10. Changing a shape

1. Change `PlayerStatsDoc` / `GroupStatsDoc` / `MemberH2hDoc` / `StatsGroupings` / `BoardTree` / `SortList` (the only code that touches these maps and trees) and `StatsDocsSpec` / `MemberH2hDocSpec` / `ViewQueriesSpec` (which pin the keys and the columns a reader selects).
2. Change this file in the same change.
3. A change to an existing key is a data migration of every row: say so in the ticket. A new optional key or a new dimension needs none (readers treat a missing key as empty, section 0). A stat added to the catalog and to a sport's columns has no history until the rebuild (SESSION-77).
4. Anything the client reads from these shapes goes through the SESSION-73 read API; the client never reads the tables.
5. **A reader selects only the columns it uses (SESSION-87).** The reads of a member row (the statistics list, the member detail, the leaderboard build) use `MemberStatsView` (`user_id`, `stats`, `updated_at`; a record selected by a constructor expression in the repository's JPQL, so an entity that implements it cannot defeat the projection) and never load `history` or `h2h`; only the counting job reads and writes the whole row as the entity. `ViewQueriesSpec` pins the query text. A new wide column added to these tables needs no change to the readers.

## 11. The `sessions` stat (SESSION-82)

`sessions` is the ninth catalog stat (id 9, kind `SESSIONS`, **single players only**): it counts sessions, not games. It is counted once per session and player by `StatsCounters.addSession`, never by a game, in the player's own totals (`all`), in the group member row (only while the group's switch is on), and, only for a player who had a ranking game in the session, in the ranked counters and the region and country scopes. A pair or team entry never holds it (`StatisticsSchema.collectedForCombos()` leaves it out) and a ranking rule for a `PARTNER` board cannot name it (`STAT_NOT_FOR_KIND`).

What makes a session count for a player is the sport's own config, `record.scoreboard.config.sessions = { "when": ["joined", "atLeast1Game"], "combine": "AND" | "OR" }` (`StatisticsSchema.SessionsRule`): `joined` (a joined participant when the session was counted; since SESSION-94 a group member can have a game without having joined, so the two conditions are independent), `atLeast1Game` (a counted game in it), or both, met together (`AND`) or either (`OR`, the default when two are listed). **The default is `joined` alone.** A counted game needs a joined player, so today `AND` counts the same players as `atLeast1Game` and `OR` the same as `joined`; the form is kept for conditions that are not implied. An unknown entry is dropped and nothing usable is the default. `enabled: false` (default `true`) lists the column but does not collect it: the column is dropped and nothing is counted. The config is read leniently like the rest of the schema, and the client ignores it.

A session with no games still counts its joined players when the rule allows it (`joined`): the engine does not stop at `NO_RECORDS`. The job's `result` gains `sessions` (the players counted for the session itself); a session with only those is `DONE`, and a revived job row whose result already says `sessions` counts them no second time. **No history:** counters stored before this stat have no `sessions`; it counts the sessions processed after the sport lists it, until the SESSION-77 rebuild. A group's own config of it for its member row is SESSION-83.

### 11.1 A group's own list of stats (SESSION-83, SESSION-84)

A group owner or admin can give the group's **member row and board** its own stat list with `stats_config` (jsonb, nullable, on `group_session_settings`, V109), set by `statsConfig` on `PUT /api/sessions/group/{groupId}/settings`. It is a partial scoreboard like the sport's `record.scoreboard`: `{ "columns": ["games", "wins", "sessions"], "config": { "sessions": { "when": ["atLeast1Game"], "combine": "OR" } } }`. Omitted or `null` keeps the stored value, `{}` clears it (the sport's list applies again). A wrong config is `400 SESSION_GROUP_STATS_CONFIG_INVALID`; only `sessions` has settings.

- **The group's list replaces the sport's default list**, for the group's rows and board only: a stat left out is excluded (it is neither counted in the group's rows nor shown or ranked there), and **a stat the sport does not list can be named** (the group opts in; the player's own totals stay off because the sport does not collect it). A stat the sport disabled (`config.{stat}.enabled = false`), and a formula that needs one, can never be named (`STAT_DISABLED_BY_SPORT`). A listed formula keeps its operands stored. `config.sessions` replaces the sport's rule for what makes a session count; either part may be left out and the sport's applies. Own totals and the ranked, region and country counters always follow the sport.
- **One view, built on the fly** (`StatisticsSchema.forGroup`): the engine (the group member row, its partner counters, the `sessions` rule), the statistics read API for the group's endpoints (list and member detail; their pair and partner entries answer the combos' columns only), the board builder and the group's rule validation all build it from the sport's **current** schema and the group's stored list, so a later change of the sport's schema reaches the group at once and nothing of the view is stored.
- **Ranking rules:** a rule the group board inherits (the sport's or a country's) is read through the view: a sort key or a precondition on a stat the group's list cannot value is **silently ignored** when the board is rebuilt, a weighted sum loses the terms it cannot value, and a rule with no sort key left builds no board. A change of the list **does not mark the board dirty**: it is rebuilt with the new list the next time it is dirty (a counted game, the nightly run). The group's **own** rule is still validated: a new rule cannot name a stat the group's list lacks (`STAT_NOT_COLLECTED`), and dropping a stat from the list while the group's own rule names it is `409 SESSION_GROUP_STAT_IN_USE`. A board reads only the stats the list holds, never a stale number of a dropped one.
- **The answer** carries `statsConfig` (the group's own, or `null`) and `effectiveStatsConfig`, built on the fly against the sport's current schema: `{ "columns": [...], "config": {"sessions": {"when": [...], "combine": "OR"}}, "off": {"<stat>": "<reason>"} }`; `off` holds every other catalog stat with why it is not in the list: `SPORT_DISABLED` (the sport's hard off), `OPERAND_DISABLED` (a formula that needs such a stat) or `NOT_IN_LIST`. It is `null` while the sport's statistics are off. A change is announced in the group (`GROUP_STATS_CONFIG_CHANGED`, no push) and applies to sessions counted from then on: there is no history before SESSION-77, and a stat dropped from the list and added back resumes counting from then with its old stored number in place.

### 11.2 The sport's config for any stat, and the group view (SESSION-84)

- **Every sport supports every stat of the catalog** (`StatsCatalog`, 9 today). `record.scoreboard.columns` is the **default list** of every board and statistics answer; the customizations are the group's own list (SESSION-84, slice 2) and the `sessions` config (SESSION-82, 83).
- **`record.scoreboard.config.{stat}.enabled = false` disables any catalog stat for the whole sport** (the application admin has a reason): it leaves the columns, the collected stats and the sort needs, and so does a **formula that needs it** (a stored schema is read leniently, so such a formula is simply dropped). `config.sessions` also takes `when` and `combine` (11).
- **A save is checked** (`PUT /api/sports/{id}/result-schema`, `StatisticsSchemaValidator` through the sport module's `ResultSchemaValidator`): `config` must be an object keyed by catalog stats, each an object; `enabled` a boolean; `when` and `combine` valid; and a **formula listed in `columns` must not have a disabled operand** (`winRate` needs `games` and `wins`, `winDiff` needs `wins` and `losses`, `scoreDiff` needs `scoreFor` and `scoreAgainst`): `400 SPORT_RESULT_SCHEMA_INVALID`, the message names the path and the stat. A schema already stored is never refused when read.
- **The group view** (`StatisticsSchema.forGroup(groupConfig)`): the group's `columns` replace the sport's default list (a stat left out is excluded, a stat the sport does not list is opted in), a stat the sport disabled is never in it, nor a formula that needs one; its `config.sessions` replaces the sport's rule; the collected stats are those the columns need; `groupBy`, draws and the ranking numbers are the sport's.
- **Pair, partner and team entries** of the statistics read API answer only the stats that apply to them (`forCombos()`): a pair row has no `sessions` column (a bug of SESSION-82, fixed in SESSION-84).


## 12. Seasons (SESSION-55, V111 to V113)

A season is a group's period of at most 31 days with its own statistics and its own leaderboard. Its rows are the **same shapes as a group's**, so section 4 and section 5 apply unchanged; only the keys differ.

- **`group_seasons`** (one row per season): `start_at`, `end_at` (UTC instants, the half-open range `[start_at, end_at)`: the start of the first day to the start of the day after the last, in the group's timezone when the season was saved; **no timezone is stored**), `status` (`SCHEDULED`, `ONGOING`, `COMPLETED`, `FINALISED`, `CANCELLED`), `collection_mode` (`AUTO`, `MANUAL`), `inherit_ranks`, `stats_config` (`{columns, config}`, the season's own stat list: the group view of section 11.1, copied at creation) and `ranking_rule` (`{SINGLE|PARTNER: {sort, require}}`, copied at creation), both editable only while the season is `SCHEDULED` and has not started.
- **`group_season_sessions`**: the sessions linked to a `MANUAL` season, `(season_id, session_id)`.
- **`season_member_stats`** (one row per season and user): `stats` and `history` exactly as section 4 (counters, groupings by member number, pointers), counted through the season's own stat list. Each also has the `h2h` column of section 5 (the season's own head-to-head; the table `season_stats` was dropped by V116). A season has no ranked split.
- **`group_seasons.counted_sessions`, the counting ledger**: `{"<sessionId>": {"g": [<recordId>, ...], "p": ["<userId>", ...]}}`: for each session the season counted, `g` the records counted (the games) and `p` the players given a `sessions` count. A session in it is never added again; unlinking a session subtracts exactly its entry (the games counted into blank rows and taken off the real ones; an entry the subtraction empties is deleted; the history loses the pointers; the head-to-head column loses the wins and losses, its `seq` is not rolled back).
- **`group_seasons.init_ranks`** (V113): `{"SINGLE": {"<member number>": rank}, "PARTNER": {"<number>,<number>": rank}}`, the rank of every player and pair on the group's stored board when an inheriting season turned `ONGOING`; `null` when the season does not inherit or has not started. Written once.
- **The season board** is a `leaderboard_entry` row with `scope_type = 'SEASON'` and the season id as `scope_id`, one per kind, built whole from `season_member_stats` with the season's own `ranking_rule`. **Its leaf has a third part: `subject~prevRank~initRank`** (`subject~~initRank` when the subject was not on the board in the build before, no third part when the season has no initial rank for it); `initRank` is read from `init_ranks`. A board that is not a season's is written as in section 7.
- **The reads** answer the group's shapes: `GET /api/sessions/group/{groupId}/seasons/{id}/stats` and `.../stats/members/{userId}` as 9.4 and 9.5 (through the season's own stat list), `GET .../seasons/{id}/leaderboard?kind=&cursor=&size=` as 9.6 with `initRank` on every entry (`null` on a board that is not a season's), `POST .../seasons/{id}/leaderboard/refresh` (owner or admin, the group board's cooldown).
