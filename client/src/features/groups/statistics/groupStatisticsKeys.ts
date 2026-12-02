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
};
