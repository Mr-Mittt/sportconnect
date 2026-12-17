import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { feedKeys } from '../queryKeys';
import type { ApiResponse } from '@/shared/types/api';

/**
 * Wraps PUT /api/groups/join-requests/{requestId}/decline (owner/admin
 * only). Same blunt `feedKeys.all` invalidation as `useAcceptJoinRequest` —
 * the join-requests list needs to refetch either way.
 *
 * CLIENT-GROUP-NOTIF-2 (group-impl B36): an optional `reason` is trimmed and sent as `{ reason }`, and
 * the requester reads it in their notification. A missing or blank reason sends no body at all, exactly
 * as before.
 */
export interface DeclineJoinRequestVariables {
  requestId: number;
  reason?: string;
}

export function useDeclineJoinRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ requestId, reason }: DeclineJoinRequestVariables) => {
      const trimmed = reason?.trim();
      await apiClient.put<ApiResponse<void>>(
        `/groups/join-requests/${requestId}/decline`,
        trimmed ? { reason: trimmed } : undefined,
      );
      return requestId;
    },
    // CLIENT-ERR-5: GroupsPage reports a failure in GroupActionErrorDialog, so the global toast is off.
    meta: { errorDisplay: 'inline' },
    onSettled: () => queryClient.invalidateQueries({ queryKey: feedKeys.all }),
  });
}
