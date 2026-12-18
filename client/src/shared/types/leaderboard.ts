import type { StatsPlayer } from './statistics';
import type { ResetState } from './statsReset';

/** The two boards of a sport: single players, or pairs/partners. Mirrors the `kind` the leaderboard endpoints take. */
export type LeaderboardKind = 'SINGLE' | 'PARTNER';

/** One element of a board's sort list: a catalog stat, or a weighted sum of catalog stats (SESSION-54). */
export type LeaderboardSortItem =
  { key: string; dir: 'ASC' | 'DESC' } | { sum: Record<string, number>; dir: 'ASC' | 'DESC' };

/** Mirrors `LeaderboardEntryDto`. */
export interface LeaderboardEntry {
  /** Competition rank: equal entries share it (1, 1, 3). */
  rank: number;
  /** The rank in the build before; `null` when the entry was not listed then (nothing is shown for it). */
  prevRank: number | null;
  /** A season board's rank when the season started (CLIENT-SESSION-68); `null` on every other board. */
  initRank: number | null;
  /** One player (`SINGLE`) or two (`PARTNER`). */
  players: StatsPlayer[];
  /** The sort values, in the order of the board's `sort` list (`null` where there is none). */
  values: Array<number | null>;
}

/** Mirrors `LeaderboardResponse` (`GET .../leaderboard`, `/leaderboards/regions/{id}`, `/leaderboards/countries/{id}`). */
export interface LeaderboardResponse {
  sportId: number;
  scopeType: string;
  scopeId: number;
  kind: LeaderboardKind;
  /** The board's own sort list as it was built: what the columns of `values` are. */
  sort: LeaderboardSortItem[];
  /** Entries on the board before anyone is hidden. */
  total: number;
  entries: LeaderboardEntry[];
  /** The caller's best entry anywhere on the board, or `null` when not listed. */
  me: LeaderboardEntry | null;
  /** The cursor of the next page; send it back as `cursor`. A page can be shorter than `size` while this is set. */
  nextCursor: number | null;
  /** When the board was built; `null` means it was never built (an empty board, not an error). */
  rankedAt: string | null;
  /** CLIENT-SESSION-82 (SESSION-105): a group board only; `PENDING` or `FAILED` while the group's reset is recounted (the entries are empty then). Absent from an older server. */
  resetState?: ResetState;
}

/** Mirrors `LeaderboardRefreshResponse` (`POST /api/sessions/group/{groupId}/leaderboard/refresh`). */
export interface LeaderboardRefreshResponse {
  rankedAt: string;
  /** The earliest time the next refresh is accepted. */
  nextRefreshAt: string;
}

/** Which board is read: the group's (the sport is the group's), a season's (CLIENT-SESSION-68) or a region's or country's for a sport. */
export type LeaderboardScope =
  | { type: 'group'; groupId: number }
  | { type: 'season'; groupId: number; seasonId: number }
  | { type: 'region'; regionId: number; sportId: number }
  | { type: 'country'; countryId: number; sportId: number };

/** One precondition of a ranking rule (`require`): a player or pair must meet it to be listed. */
export interface RankingRequire {
  key: string;
  op: '>=' | '>' | '<=' | '<' | '=';
  value: number;
}

/** Mirrors `RankingRuleResponse` (`GET /api/sessions/group/{groupId}/leaderboard/rules`: the rules the group set for itself; a kind with none follows the sport's). */
export interface RankingRule {
  sportId: number;
  scopeType: string;
  scopeId: number | null;
  kind: LeaderboardKind;
  sort: LeaderboardSortItem[];
  require: RankingRequire[];
  version: number | null;
  updatedAt: string | null;
}

/** `PUT /api/sessions/group/{groupId}/leaderboard/rules`: `scopeType` and `scopeId` are ignored by the server (the rule is this group's). */
export interface RankingRulePayload {
  kind: LeaderboardKind;
  sort: LeaderboardSortItem[];
  require: RankingRequire[];
}
