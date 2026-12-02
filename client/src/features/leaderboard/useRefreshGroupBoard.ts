import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getApiError } from '@/shared/lib/apiError';
import type { ApiResponse } from '@/shared/types/api';
import type { LeaderboardRefreshResponse } from '@/shared/types/leaderboard';
import { leaderboardKeys } from './leaderboardKeys';

/** The time (ms since the epoch) the group's next refresh is accepted, or `null` when nothing is known. Lives in the query cache. */
export function useRefreshAvailableAt(groupId: number, seasonId?: number): number | null {
  const query = useQuery({
    queryKey: leaderboardKeys.cooldown(groupId, seasonId),
    queryFn: () => null as number | null,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return query.data ?? null;
}

/**
 * CLIENT-SESSION-42: "Build now" for the group's board (owner or admin), `POST /api/sessions/group/{groupId}/leaderboard/refresh`. A success
 * answers `{rankedAt, nextRefreshAt}`; a 429 `SESSION_RANKING_COOLDOWN` carries `retryAfterSeconds`. Either way the time the next refresh is
 * accepted is written to the cache (so the countdown survives a tab switch) and, on success, the group's boards are read again. A 409
 * (`SESSION_RANKING_IN_PROGRESS`, `SESSION_GROUP_STATISTICS_OFF`) and a 403 are left to the caller to show.
 *
 * CLIENT-SESSION-68: with a `seasonId` it builds that **season's** board (`POST .../seasons/{id}/leaderboard/refresh`, the same answers, its own cooldown).
 */
export function useRefreshGroupBoard(groupId: number, seasonId?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        const response = await apiClient.post<ApiResponse<LeaderboardRefreshResponse>>(
          seasonId === undefined
            ? `/sessions/group/${groupId}/leaderboard/refresh`
            : `/sessions/group/${groupId}/seasons/${seasonId}/leaderboard/refresh`,
        );
        return response.data.data;
      } catch (error) {
        const apiError = getApiError(error);
        const retry = apiError.params?.retryAfterSeconds;
        if (apiError.code === 'SESSION_RANKING_COOLDOWN' && typeof retry === 'number') {
          queryClient.setQueryData(
            leaderboardKeys.cooldown(groupId, seasonId),
            Date.now() + retry * 1000,
          );
        }
        throw error;
      }
    },
    onSuccess: (result) => {
      queryClient.setQueryData(
        leaderboardKeys.cooldown(groupId, seasonId),
        Date.parse(result.nextRefreshAt),
      );
      void queryClient.invalidateQueries({
        queryKey:
          seasonId === undefined
            ? leaderboardKeys.group(groupId)
            : leaderboardKeys.season(groupId, seasonId),
      });
    },
  });
}
