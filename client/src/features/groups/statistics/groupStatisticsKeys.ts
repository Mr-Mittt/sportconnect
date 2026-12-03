/** CLIENT-SESSION-65: TanStack Query keys of the group's Statistics tab; CLIENT-SESSION-68: with a season id, the season's own (`GET .../seasons/{id}/stats`). */
export const groupStatisticsKeys = {
  all: ['groupStatistics'] as const,
  /** `GET /sessions/group/{groupId}/stats`: the members list (its pages share the key). */
  members: (groupId: number, seasonId?: number) =>
    seasonId === undefined
      ? ([...groupStatisticsKeys.all, groupId, 'members'] as const)
      : ([...groupStatisticsKeys.all, groupId, 'season', seasonId, 'members'] as const),
  /** `GET /sessions/group/{groupId}/stats/members/{userId}`: one member's detail. */
  member: (groupId: number, userId: string, seasonId?: number) =>
    seasonId === undefined
      ? ([...groupStatisticsKeys.all, groupId, 'member', userId] as const)
      : ([...groupStatisticsKeys.all, groupId, 'season', seasonId, 'member', userId] as const),
  /** CLIENT-SESSION-56: `GET .../h2h/members/{userId}/opponents`: one member against every opponent (all pages share the key). */
  h2hOpponents: (groupId: number, userId: string, seasonId?: number) =>
    [...groupStatisticsKeys.all, groupId, seasonId ?? 'all', 'h2h', userId, 'opponents'] as const,
  /** CLIENT-SESSION-56: `GET .../h2h/members/{userId}/partners/{partnerId}/pairs`: a member and a partner against every opposing pair. */
  h2hPairs: (groupId: number, userId: string, partnerId: string, seasonId?: number) =>
    [...groupStatisticsKeys.all, groupId, seasonId ?? 'all', 'h2h', userId, 'pairs', partnerId] as const,
};
