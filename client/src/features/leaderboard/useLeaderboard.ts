import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type {
  LeaderboardEntry,
  LeaderboardKind,
  LeaderboardResponse,
  LeaderboardScope,
} from '@/shared/types/leaderboard';
import { leaderboardKeys } from './leaderboardKeys';

/** How many entries one page asks for (the server accepts 1 to 50). */
export const LEADERBOARD_PAGE_SIZE = 20;

/** The endpoint and fixed params of a board; the cursor is added per page. */
function requestFor(scope: LeaderboardScope): { url: string; params: Record<string, number> } {
  switch (scope.type) {
    case 'group':
      return { url: `/sessions/group/${scope.groupId}/leaderboard`, params: {} };
    case 'season':
      return {
        url: `/sessions/group/${scope.groupId}/seasons/${scope.seasonId}/leaderboard`,
        params: {},
      };
    case 'region':
      return { url: `/leaderboards/regions/${scope.regionId}`, params: { sportId: scope.sportId } };
    case 'country':
      return {
        url: `/leaderboards/countries/${scope.countryId}`,
        params: { sportId: scope.sportId },
      };
  }
}

/**
 * CLIENT-SESSION-42: one board (a group's, a region's or a country's) as an infinite query over its **cursor** pages (SESSION-54): each page
 * sends the previous `nextCursor`, never a page number, and a page can hold fewer than `size` entries while `nextCursor` is still set.
 * `sort`, `total`, `me` and `rankedAt` are read from the first page. A board never built is an empty answer with a null `rankedAt`. Errors
 * (403 `SESSION_GROUP_MEMBER_REQUIRED`, 404 `SPORT_NOT_FOUND`) are not retried; the caller shows them. `enabled` keeps it off until needed.
 */
export function useLeaderboard(
  scope: LeaderboardScope | undefined,
  kind: LeaderboardKind,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey:
      scope === undefined ? [...leaderboardKeys.all, 'none'] : leaderboardKeys.board(scope, kind),
    queryFn: async ({ pageParam }) => {
      if (scope === undefined) throw new Error('no scope');
      const { url, params } = requestFor(scope);
      const response = await apiClient.get<ApiResponse<LeaderboardResponse>>(url, {
        params: {
          ...params,
          kind,
          size: LEADERBOARD_PAGE_SIZE,
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
      });
      return response.data.data;
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: enabled && scope !== undefined,
    retry: false,
  });

  const first = query.data?.pages[0];
  const entries: LeaderboardEntry[] = (query.data?.pages ?? []).flatMap((page) => page.entries);

  return {
    /** The first page: `sort`, `total`, `me`, `rankedAt`. */
    board: first,
    /** The entries loaded so far, in rank order. */
    entries,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    /** Any fetch in flight, a refetch included (the reset notice's Refresh button waits on it). */
    isFetching: query.isFetching,
    isError: query.isError,
    /** A failed page after the first: the rows already loaded stay. */
    isPageError: query.isFetchNextPageError,
    error: query.error,
    refetch: query.refetch,
  };
}
