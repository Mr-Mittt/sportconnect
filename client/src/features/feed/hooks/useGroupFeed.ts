import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getNextFeedCursor, type FeedCursor } from '../pagination';
import { feedKeys } from '../queryKeys';
import type { CursorApiResponse, Post } from '../types';

const PAGE_SIZE = 20;

/**
 * Wraps GET /api/posts/group/{groupId} (membership-gated — the caller must
 * belong to the group) in the same id-cursor `useInfiniteQuery` shape as
 * `usePersonalFeed` (B10/FEED-17): the first page sends no cursor; every
 * "load more" sends `topId` and `bottomId`, the largest and smallest post id
 * across all loaded pages, and the server answers with the posts newer than
 * the top first, then older ones. Disabled while `groupId` is undefined (e.g.
 * no group selected yet), so callers don't need their own `enabled` guard.
 */
export function useGroupFeed(groupId: number | undefined) {
  return useInfiniteQuery({
    queryKey: feedKeys.groupFeed(groupId ?? -1),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<CursorApiResponse<Post>>(`/posts/group/${groupId}`, {
        params: {
          size: PAGE_SIZE,
          ...(pageParam ? { topId: pageParam.topId, bottomId: pageParam.bottomId } : {}),
        },
      });
      return response.data.data;
    },
    initialPageParam: null as FeedCursor | null,
    getNextPageParam: (lastPage, allPages) => getNextFeedCursor(lastPage, allPages),
    enabled: groupId !== undefined,
  });
}
