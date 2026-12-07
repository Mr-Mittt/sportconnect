import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getNextFeedCursor, type FeedCursor } from '@/features/feed/pagination';
import type { CursorApiResponse, Post } from '@/features/feed/types';
import { profileKeys } from './queryKeys';

const PAGE_SIZE = 20;

/**
 * Wraps `GET /api/posts/mine` — the caller's own posts, for the `/profile`
 * Posts tab, read by id cursor like `usePersonalFeed`/`useGroupFeed`
 * (B10/FEED-17): no cursor on the first page, then `topId` and `bottomId`
 * (the largest and smallest post id across all loaded pages) on every load
 * more. Same native `useInfiniteQuery` shape (`{ data, isLoading, isError,
 * fetchNextPage, hasNextPage, ... }`), no custom wrapping.
 *
 * Named `useMyPosts` rather than `useUserPosts(userId)` (PROFILE-0's
 * original spec) — verified against the real `PostController` at pickup:
 * there is no `GET /api/posts/user/{userId}`, only `/posts/mine`, which
 * derives the caller from the auth principal and takes no id param. This
 * matches the page's own "own profile only" scope (`PROFILE_PAGE_DESIGN.md`
 * §1) exactly, so no arbitrary-user variant is needed here.
 *
 * `profileKeys.myPosts()` is built off `feedKeys.all` (PROFILE-2 correction)
 * so `useLikePost`/`useUnlikePost`/`useDeletePost`'s existing cache updates
 * reach this bucket automatically — see `queryKeys.ts`'s comment for why.
 */
export function useMyPosts() {
  return useInfiniteQuery({
    queryKey: profileKeys.myPosts(),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<CursorApiResponse<Post>>('/posts/mine', {
        params: {
          size: PAGE_SIZE,
          ...(pageParam ? { topId: pageParam.topId, bottomId: pageParam.bottomId } : {}),
        },
      });
      return response.data.data;
    },
    initialPageParam: null as FeedCursor | null,
    getNextPageParam: (lastPage, allPages) => getNextFeedCursor(lastPage, allPages),
  });
}
