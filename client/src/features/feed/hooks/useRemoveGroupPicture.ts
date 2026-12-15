import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '../queryKeys';
import type { ApiResponse } from '@/shared/types/api';
import type { GroupInfo, GroupPictureKind } from '../types';

interface RemoveGroupPictureVariables {
  groupId: number;
  kind: GroupPictureKind;
}

/**
 * CLIENT-MEDIA-2: wraps `DELETE /api/groups/{groupId}/avatar|cover` (B35, owner or admin only): releases the uploaded picture
 * (a group with none is unchanged) and answers with the group's general data, written into the `groupInfo(groupId)` cache;
 * every user-groups list is refetched. Errors are shown inline by the caller.
 */
export function useRemoveGroupPicture() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, kind }: RemoveGroupPictureVariables) => {
      const response = await apiClient.delete<ApiResponse<GroupInfo>>(`/groups/${groupId}/${kind}`);
      return response.data.data;
    },
    onSuccess: (info, { groupId }) => {
      queryClient.setQueryData(feedKeys.groupInfo(groupId), info);
      void queryClient.invalidateQueries({ queryKey: feedKeys.userGroupsAll() });
    },
  });
}
