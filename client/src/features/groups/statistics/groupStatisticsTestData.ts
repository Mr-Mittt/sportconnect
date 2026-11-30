import type {
  GroupMemberStatisticsResponse,
  GroupStatisticsMember,
  GroupStatisticsResponse,
} from '@/shared/types/groupStatistics';
import type { StatsEntry, StatsPlayer } from '@/shared/types/statistics';

/** Test and story data for the group's statistics screens (CLIENT-SESSION-65). */

export const GROUP_COLUMNS = ['games', 'wins', 'losses', 'winRate', 'sessions'];

export const person = (id: string, fullName: string | null): StatsPlayer => ({
  id,
  fullName,
  avatarUrl: null,
});

export function member(
  id: string,
  name: string,
  games: number,
  wins: number,
): GroupStatisticsMember {
  return {
    member: person(id, name),
    values: { games, wins, losses: games - wins, winRate: wins / games, sessions: games },
  };
}

export function groupStats(
  rows: GroupStatisticsMember[] = [
    member('u1', 'Bao Nguyen', 8, 4),
    member('u2', 'Linh Tran', 7, 5),
  ],
  overrides: Partial<GroupStatisticsResponse> = {},
  paging: { number?: number; last?: boolean; totalElements?: number } = {},
): GroupStatisticsResponse {
  return {
    sportId: 1,
    columns: GROUP_COLUMNS,
    members: {
      content: rows,
      totalElements: paging.totalElements ?? rows.length,
      totalPages: 1,
      number: paging.number ?? 0,
      size: 20,
      last: paging.last ?? true,
    },
    asOf: '2026-11-24T05:31:00Z',
    ...overrides,
  };
}

export function entry(id: string, name: string, games: number): StatsEntry {
  return {
    players: [person(id, name)],
    values: {
      games,
      wins: Math.floor(games / 2),
      losses: Math.ceil(games / 2),
      winRate: 0.5,
      sessions: games,
    },
  };
}

export function memberStats(
  overrides: Partial<GroupMemberStatisticsResponse> = {},
): GroupMemberStatisticsResponse {
  return {
    sportId: 1,
    columns: GROUP_COLUMNS,
    member: person('u1', 'Bao Nguyen'),
    totals: { games: 8, wins: 4, losses: 4, winRate: 0.5, sessions: 6 },
    pairs: [],
    pairsTotal: 0,
    partners: [entry('p1', 'Linh Tran', 5), entry('p2', 'Minh Khoa', 3)],
    partnersTotal: 2,
    asOf: '2026-11-24T05:31:00Z',
    ...overrides,
  };
}
