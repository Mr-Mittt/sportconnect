// CLIENT-SESSION-41: the statistics read API (SESSION-73), typed 1:1 against modules/session/session-api/.../dto/
// {PlayerStatisticsResponse, StatsSplitDto, StatsGroupDto, StatsPlayerDto, StatsScopeDto, StatsGamesPageResponse, StatsGameDto,
// StatsGameTeamDto}.java. The jsonb behind them and every rule below are in documentation/md/STATISTICS_JSONB_REFERENCE.md, section 9.

/**
 * One stat per catalog key (`games`, `wins`, `winRate`, ...). A value is a number or `null` where there is none: a player with no
 * counted game has `null` everywhere, never zeros. A `winRate` is a ratio (2/3), not a percentage; `winDiff` and `scoreDiff` are signed.
 */
export type StatValues = Record<string, number | null>;

/** The same stats for all games, ranking games and normal games (all minus ranking; a formula is computed on the difference). */
export interface StatsSplit {
  all: StatValues;
  ranked: StatValues;
  normal: StatValues;
}

/** A player named in a statistics answer; `fullName` is `null` for an id the display lookup does not know. */
export interface StatsPlayer {
  id: string;
  fullName: string | null;
  avatarUrl: string | null;
}

/** A pair (the `TEAM` grouping, the asking player included) or one partner (the `PARTNER` grouping): its players and results. */
export interface StatsGroup {
  players: StatsPlayer[];
  values: StatsSplit;
}

/** Mirrors `StatsScopeDto.scope`: where a ranking game was played. */
export type StatsScopeKind = 'REGION' | 'COUNTRY';

/** Ranking games per place: ids only, the client resolves names from `/api/reference`; `regionId` is `null` for a `COUNTRY`. */
export interface StatsScope {
  scope: StatsScopeKind;
  countryId: number;
  regionId: number | null;
  /** Ranking games only. */
  values: StatValues;
}

/** `GET /api/stats/me?sportId=&page=&size=`. One of `pairs` and `partners` is filled (neither for a sport with no grouping). */
export interface PlayerStatisticsResponse {
  sportId: number;
  /** The sport's `record.scoreboard.columns`, in order; empty while the sport's statistics switch is off. */
  columns: string[];
  totals: StatsSplit;
  pairs: StatsGroup[];
  pairsTotal: number;
  partners: StatsGroup[];
  partnersTotal: number;
  scopes: StatsScope[];
  /** When this player's numbers were last updated; `null` for a player with no counted game. */
  asOf: string | null;
}

/** Mirrors the game `outcome` for the asking player; `null` when the sport's current schema can no longer read the record. */
export type StatsOutcome = 'WIN' | 'LOSS' | 'DRAW';

export interface StatsGameTeam {
  players: StatsPlayer[];
  /** One entry per score slot, `null` for an empty slot. */
  scores: Array<number | null>;
}

export interface StatsGame {
  recordId: number;
  sessionId: number;
  /** `null` when the session has no title. */
  title: string | null;
  playedAt: string;
  /** The ranking mark the engine recorded. */
  ranking: boolean;
  outcome: StatsOutcome | null;
  teams: [StatsGameTeam, StatsGameTeam];
}

/** `GET /api/stats/me/games`: newest first; `nextCursor` is the last record id of the page, `null` on the last page. */
export interface StatsGamesPage {
  games: StatsGame[];
  nextCursor: number | null;
}

/** Which list a sport's grouping fills: a team (football: `pairs`), a teammate (badminton: `partners`). */
export type StatsGroupKind = 'pairs' | 'partners';

/** A pair or a partner with one map of values: the shape `StatsGroupList` shows (the profile's `all` figures, a group's only figures). */
export interface StatsEntry {
  players: StatsPlayer[];
  values: StatValues;
}
