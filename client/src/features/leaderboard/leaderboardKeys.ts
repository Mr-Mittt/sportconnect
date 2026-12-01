import type { LeaderboardKind, LeaderboardScope } from '@/shared/types/leaderboard';

/** CLIENT-SESSION-42: TanStack Query keys of the leaderboards. */
export const leaderboardKeys = {
  all: ['leaderboard'] as const,
  board: (scope: LeaderboardScope, kind: LeaderboardKind) =>
    [...leaderboardKeys.all, 'board', scope, kind] as const,
  /** Every board of one group (a refresh invalidates both kinds). */
  group: (groupId: number) =>
    [...leaderboardKeys.all, 'board', { type: 'group', groupId }] as const,
  /** The time the group's next refresh is accepted (set by a refresh or a 429; lives in the cache so it survives a tab switch). */
  cooldown: (groupId: number) => [...leaderboardKeys.all, 'cooldown', groupId] as const,
};
