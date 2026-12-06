import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getNextFeedCursor, type FeedCursor } from '../pagination';
import { feedKeys } from '../queryKeys';
import type { CursorApiResponse, Post } from '../types';

const PAGE_SIZE = 20;

/**
 * Wraps GET /api/posts/feed (the caller's home feed — own posts, friends'
 * public/friends posts, and GROUP_POSTs from sport-matched groups, newest
 * created first) in TanStack's native useInfiniteQuery shape, read by id
 * cursor (B8/FEED-15). The first page sends no cursor; every "load more"
 * sends `topId` and `bottomId`, the largest and smallest post id across ALL
 * loaded pages (see `getNextFeedCursor`), and the server answers with the
 * posts newer than the top first (closest to it first), then older ones. They
 * land below the pages already shown, where the reader is scrolling.
 *
 * `sportId` goes to the server (posts of that sport and posts with no sport)
 * and into the query key, so each sport pill keeps its own loaded pages; null
 * means every sport (the Groups page "All" view).
 *
 * `enabled` (default true) lets a caller pause this query without an
 * `enabled` guard of their own — the Groups page (FEED-4) disables it while
 * a specific group's feed is showing, mirroring `useGroupFeed`'s own
 * `groupId`-driven `enabled`.
 */
export function usePersonalFeed(sportId: number | null = null, enabled = true) {
  return useInfiniteQuery({
    queryKey: feedKeys.personalFeed(sportId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<CursorApiResponse<Post>>('/posts/feed', {
        params: {
          size: PAGE_SIZE,
          ...(pageParam ? { topId: pageParam.topId, bottomId: pageParam.bottomId } : {}),
          ...(sportId !== null ? { sportId } : {}),
        },
      });
      return response.data.data;
    },
    initialPageParam: null as FeedCursor | null,
    getNextPageParam: (lastPage, allPages) => getNextFeedCursor(lastPage, allPages),
    enabled,
  });
}
