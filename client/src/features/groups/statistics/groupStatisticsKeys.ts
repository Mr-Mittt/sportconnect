/** CLIENT-SESSION-65: TanStack Query keys of the group's Statistics tab. */
export const groupStatisticsKeys = {
  all: ['groupStatistics'] as const,
  /** `GET /sessions/group/{groupId}/stats`: the members list (its pages share the key). */
  members: (groupId: number) => [...groupStatisticsKeys.all, groupId, 'members'] as const,
  /** `GET /sessions/group/{groupId}/stats/members/{userId}`: one member's detail. */
  member: (groupId: number, userId: string) =>
    [...groupStatisticsKeys.all, groupId, 'member', userId] as const,
};
