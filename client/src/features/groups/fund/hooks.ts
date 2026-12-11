import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import { fundKeys } from './queryKeys';
import type { ChangeFundTreasurerPayload, GroupFundState, UpdateGroupFundPayload } from './types';

/**
 * CLIENT-GROUP-FUND-1: `GET /api/groups/{groupId}/fund` (any member). The Groups page reads it for the selected group even while the Fund
 * tab is closed, because the state decides whether the tab shows at all (`isFundTabVisible`).
 */
export function useGroupFund(groupId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: fundKeys.state(groupId ?? -1),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund`);
      return response.data.data;
    },
    enabled: enabled && groupId !== undefined,
  });
}

interface UpdateFundVariables {
  groupId: number;
  payload: UpdateGroupFundPayload;
}

/** `PUT /api/groups/{groupId}/fund` (owner or admin). The answer is the new state, so it goes straight into the cache. */
export function useUpdateGroupFund() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, payload }: UpdateFundVariables) => {
      const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund`, payload);
      return response.data.data;
    },
    onSuccess: (state, { groupId }) => {
      queryClient.setQueryData(fundKeys.state(groupId), state);
    },
  });
}

interface ChangeTreasurerVariables {
  groupId: number;
  payload: ChangeFundTreasurerPayload;
}

/** `PUT /api/groups/{groupId}/fund/treasurer` (owner or admin): the open tasks move to the new Treasurer on the server; the answer is the new state. */
export function useChangeFundTreasurer() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, payload }: ChangeTreasurerVariables) => {
      const response = await apiClient.put<ApiResponse<GroupFundState>>(`/groups/${groupId}/fund/treasurer`, payload);
      return response.data.data;
    },
    onSuccess: (state, { groupId }) => {
      queryClient.setQueryData(fundKeys.state(groupId), state);
    },
  });
}
