import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '../queryKeys';
import type { ApiResponse } from '@/shared/types/api';
import type { GroupInfo, GroupPictureKind } from '../types';

interface SetGroupPictureVariables {
  groupId: number;
  kind: GroupPictureKind;
  /** A picture the caller uploaded and confirmed (`useImageUpload`, purpose `GROUP_AVATAR` / `GROUP_COVER`). */
  mediaId: string;
}

/**
 * CLIENT-MEDIA-2: wraps `PUT /api/groups/{groupId}/avatar|cover` (B35, owner or admin only). The server claims the confirmed
 * upload, releases the previous one and answers with the group's general data carrying the new signed URL; that answer is
 * written into the `groupInfo(groupId)` cache and every user-groups list is refetched, so the banner and the cards show it.
 * The error is shown inline by the caller (a `MEDIA_*` code, or `GROUP_ADMIN_REQUIRED`), never as a toast.
 */
export function useSetGroupPicture() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { errorDisplay: 'inline' },
    mutationFn: async ({ groupId, kind, mediaId }: SetGroupPictureVariables) => {
      const response = await apiClient.put<ApiResponse<GroupInfo>>(`/groups/${groupId}/${kind}`, { mediaId });
      return response.data.data;
    },
    onSuccess: (info, { groupId }) => {
      queryClient.setQueryData(feedKeys.groupInfo(groupId), info);
      void queryClient.invalidateQueries({ queryKey: feedKeys.userGroupsAll() });
    },
  });
}
