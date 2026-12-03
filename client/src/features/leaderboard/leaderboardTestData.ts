import type {
  LeaderboardEntry,
  LeaderboardKind,
  LeaderboardResponse,
  LeaderboardSortItem,
} from '@/shared/types/leaderboard';

/** Test and story data for the leaderboards (CLIENT-SESSION-42). */

export const SORT: LeaderboardSortItem[] = [
  { key: 'wins', dir: 'DESC' },
  { key: 'games', dir: 'DESC' },
  { key: 'winRate', dir: 'DESC' },
];

export const person = (id: string, fullName: string | null) => ({ id, fullName, avatarUrl: null });

export function entry(
  rank: number,
  prevRank: number | null,
  players: Array<[string, string | null]>,
  values: Array<number | null> = [10, 14, 0.714],
): LeaderboardEntry {
  return {
    rank,
    prevRank,
    initRank: null,
    players: players.map(([id, name]) => person(id, name)),
    values,
  };
}

/** Ranks 1, 1, 3: the first two share a rank. */
export const TIED_ENTRIES: LeaderboardEntry[] = [
  entry(1, 2, [['u1', 'Linh Tran']]),
  entry(1, 1, [['u2', 'Bao Nguyen']]),
  entry(3, null, [['u3', 'Minh Khoa']], [8, 12, 0.667]),
];

export function board(
  entries: LeaderboardEntry[] = TIED_ENTRIES,
  overrides: Partial<LeaderboardResponse> = {},
  kind: LeaderboardKind = 'SINGLE',
): LeaderboardResponse {
  return {
    sportId: 1,
    scopeType: 'GROUP',
    scopeId: 7,
    kind,
    sort: SORT,
    total: entries.length,
    entries,
    me: null,
    nextCursor: null,
    rankedAt: '2026-11-24T05:31:00Z',
    ...overrides,
  };
}

/** A sport that shows the pair board by default: `record.leaderboard` is `PARTNER` and its scoreboard groups by `PARTNER` (CLIENT-SESSION-71). */
export const PAIRS_SCHEMA = {
  record: {
    leaderboard: 'PARTNER',
    scoreboard: { columns: ['games', 'wins', 'losses', 'winRate'], groupBy: [{ by: 'PARTNER' }] },
  },
};
