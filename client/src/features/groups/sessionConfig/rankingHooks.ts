import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { leaderboardKeys } from '@/features/leaderboard/leaderboardKeys';
import type { ApiResponse } from '@/shared/types/api';
import type { LeaderboardKind, RankingRule, RankingRulePayload } from '@/shared/types/leaderboard';
import { sessionConfigKeys } from './queryKeys';

/**
 * CLIENT-SESSION-62 (SESSION-54 slice B): the rules a group set for itself, `GET /api/sessions/group/{groupId}/leaderboard/rules` (any member).
 * A kind with none follows the sport's rule, which members cannot read (an admin API): the order in force then comes from the board's own `sort`.
 */
export function useGroupRankingRules(groupId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: sessionConfigKeys.rankingRules(groupId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<RankingRule[]>>(
        `/sessions/group/${groupId}/leaderboard/rules`,
      );
      return response.data.data;
    },
    enabled: enabled && groupId !== undefined,
    retry: false,
  });
}

/**
 * CLIENT-SESSION-73 (SESSION-90): the sport's default ranking rules, `GET /api/sessions/ranking/rules/{sportId}` (any signed-in user, by sport, no group):
 * the SPORT-scope rule of each board kind that has one, as the admin set it. What "Reset to default" fills a ranking part with. A load error (a sport with
 * statistics off is 404 `SPORT_NOT_FOUND`) is not shown: the part just has no sport rule to reset to.
 */
export function useSportDefaultRankingRules(sportId: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: sessionConfigKeys.sportDefaultRules(sportId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<RankingRule[]>>(
        `/sessions/ranking/rules/${sportId}`,
      );
      return response.data.data;
    },
    enabled: enabled && sportId !== null && sportId !== undefined,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * `PUT /api/sessions/group/{groupId}/leaderboard/rules` (owner or admin): set the group's own sort list (up to four keys) and conditions for one
 * kind. The rules and the group's boards are read again (the server rebuilds the board soon after the save). A failure shows inline, under the part.
 */
export function useSaveGroupRankingRule(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (payload: RankingRulePayload) => {
      const response = await apiClient.put<ApiResponse<RankingRule>>(
        `/sessions/group/${groupId}/leaderboard/rules`,
        payload,
      );
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionConfigKeys.rankingRules(groupId) });
      void queryClient.invalidateQueries({ queryKey: leaderboardKeys.group(groupId) });
    },
  });
}

/** `DELETE /api/sessions/group/{groupId}/leaderboard/rules?kind=` (owner or admin): the board follows the sport's rule again. */
export function useDeleteGroupRankingRule(groupId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async (kind: LeaderboardKind) => {
      await apiClient.delete(`/sessions/group/${groupId}/leaderboard/rules`, { params: { kind } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionConfigKeys.rankingRules(groupId) });
      void queryClient.invalidateQueries({ queryKey: leaderboardKeys.group(groupId) });
    },
  });
}
