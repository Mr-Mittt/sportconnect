import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getNextPageParam } from '../pagination';
import { feedKeys } from '../queryKeys';
import type { PagedApiResponse, SuggestedGroup } from '../types';

export const SUGGESTED_GROUPS_PAGE_SIZE = 10;

/**
 * Wraps GET /api/groups/suggested (B26): public groups the caller is not in, with no pending request or invitation, that are not full,
 * the ones with an active broadcast first (newest broadcast first), then the newest groups. Paged by page number like the other feeds.
 * `sportId` is the active sport; undefined (a caller with no sport profile) asks for every sport. Because the server pages by number,
 * a group can repeat across two pages when the list shifts between requests: the caller drops duplicates (`useSuggestedGroupsData`).
 */
export function useSuggestedGroups(sportId: number | undefined, enabled = true) {
  return useInfiniteQuery({
    queryKey: feedKeys.suggestedGroups(sportId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<PagedApiResponse<SuggestedGroup>>('/groups/suggested', {
        params: {
          ...(sportId !== undefined ? { sportId } : {}),
          page: pageParam,
          size: SUGGESTED_GROUPS_PAGE_SIZE,
        },
      });
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam,
    enabled,
  });
}
