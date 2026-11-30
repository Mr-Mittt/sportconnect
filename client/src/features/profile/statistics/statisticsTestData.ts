import type {
  PlayerStatisticsResponse,
  StatsGame,
  StatsGroup,
  StatsPlayer,
  StatsSplit,
  StatValues,
} from '@/shared/types/statistics';

/** Test and story data for the statistics screens (CLIENT-SESSION-41). */

export const player = (id: string, fullName: string | null = id): StatsPlayer => ({
  id,
  fullName,
  avatarUrl: null,
});

export function split(
  all: StatValues,
  ranked: StatValues = {},
  normal: StatValues = {},
): StatsSplit {
  return { all, ranked, normal };
}

export const COLUMNS = ['games', 'wins', 'losses', 'winRate', 'scoreDiff', 'sessions'];

export function group(id: string, name: string, games: number, wins: number): StatsGroup {
  return {
    players: [player(id, name)],
    values: split({
      games,
      wins,
      losses: games - wins,
      winRate: wins / games,
      scoreDiff: wins * 2,
      sessions: games,
    }),
  };
}

export function stats(overrides: Partial<PlayerStatisticsResponse> = {}): PlayerStatisticsResponse {
  return {
    sportId: 1,
    columns: COLUMNS,
    totals: split(
      { games: 8, wins: 4, losses: 4, winRate: 0.5, scoreDiff: 6, sessions: 6 },
      { games: 2, wins: 1, losses: 1, winRate: 0.5, scoreDiff: 2, sessions: 2 },
      { games: 6, wins: 3, losses: 3, winRate: 0.5, scoreDiff: 4, sessions: 4 },
    ),
    pairs: [],
    pairsTotal: 0,
    partners: [group('p1', 'Linh Tran', 5, 3), group('p2', 'Minh Khoa', 3, 1)],
    partnersTotal: 2,
    scopes: [],
    asOf: '2026-11-24T05:31:00Z',
    ...overrides,
  };
}

export function game(recordId: number, overrides: Partial<StatsGame> = {}): StatsGame {
  return {
    recordId,
    sessionId: 100 + recordId,
    title: `Game ${recordId}`,
    playedAt: '2026-11-20T10:00:00Z',
    ranking: false,
    outcome: 'WIN',
    teams: [
      { players: [player('me', 'Jordan Lee'), player('p1', 'Linh Tran')], scores: [21] },
      { players: [player('o1', 'Opponent One'), player('o2', 'Opponent Two')], scores: [15] },
    ],
    ...overrides,
  };
}
