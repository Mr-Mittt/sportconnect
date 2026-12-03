import type { LeaderboardKind, LeaderboardScope } from '@/shared/types/leaderboard';

/** CLIENT-SESSION-42: TanStack Query keys of the leaderboards. */
export const leaderboardKeys = {
  all: ['leaderboard'] as const,
  board: (scope: LeaderboardScope, kind: LeaderboardKind) =>
    [...leaderboardKeys.all, 'board', scope, kind] as const,
  /** Every board of one group (a refresh invalidates both kinds). */
  group: (groupId: number) =>
    [...leaderboardKeys.all, 'board', { type: 'group', groupId }] as const,
  /** Every board of one season (a refresh invalidates both kinds). */
  season: (groupId: number, seasonId: number) =>
    [...leaderboardKeys.all, 'board', { type: 'season', groupId, seasonId }] as const,
  /**
   * The time the next refresh is accepted (set by a refresh or a 429; lives in the cache so it survives a tab switch): the group's, or, with a season
   * id, that season's own (CLIENT-SESSION-68: the cooldown is per board).
   */
  cooldown: (groupId: number, seasonId?: number) =>
    seasonId === undefined
      ? ([...leaderboardKeys.all, 'cooldown', groupId] as const)
      : ([...leaderboardKeys.all, 'cooldown', groupId, 'season', seasonId] as const),
};
