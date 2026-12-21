import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { friendKeys } from '../queryKeys';
import type { UserRelationship } from '../types';
import type { ApiResponse } from '@/shared/types/api';

/**
 * FRIEND-4: wraps `GET /api/users/{userId}/relationship` (U36), the caller's friendship state with one user and the
 * pending request's id. The user info card enables it only while it is open, so a name that is never opened costs no
 * request. The key sits under `friendKeys.all`, so every friend mutation (send, accept, decline, cancel, unfriend)
 * already refetches it on settle.
 */
export function useUserRelationship(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: friendKeys.relationship(userId),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<UserRelationship>>(
        `/users/${userId}/relationship`,
      );
      return response.data.data;
    },
    enabled,
  });
}
