import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type {
  HeadToHeadOpponent,
  HeadToHeadOpponentsResponse,
  HeadToHeadPair,
  HeadToHeadPairsResponse,
} from '@/shared/types/headToHead';
import { groupStatisticsKeys } from './groupStatisticsKeys';

/** The server's page maximum: the lists are loaded in full (the tiles and the pair summary need every entry), so use the fewest requests. */
export const HEAD_TO_HEAD_PAGE_SIZE = 50;

/** `/sessions/group/{groupId}` for the group's all-time head-to-head, `.../seasons/{seasonId}` for a season's. */
function basePath(groupId: number, seasonId: number | undefined): string {
  return seasonId === undefined
    ? `/sessions/group/${groupId}`
    : `/sessions/group/${groupId}/seasons/${seasonId}`;
}

/** The next page index while the pages loaded so far hold fewer entries than the total; `undefined` once all are in. */
function nextPage(total: number, loadedPages: number): number | undefined {
  return loadedPages * HEAD_TO_HEAD_PAGE_SIZE < total ? loadedPages : undefined;
}

/** What both hooks return besides their items. */
interface PagedState {
  /** Every page is in. */
  isComplete: boolean;
  /** The first page is in and more pages are still being fetched. */
  isCompleting: boolean;
  /** A later page failed: what is loaded stays, and `loadRest` tries again. */
  isPageError: boolean;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  /** Fetches the next page (the retry of a failed one). */
  loadRest: () => void;
}

/**
 * Keeps fetching pages while there are more and none failed: the head-to-head lists are read in full (at 50 a page, at most the group's size
 * for the opponents and 1,000 entries for the pairs), because the "most lost to" tile and the pair summary are computed over every entry.
 */
function useFetchEveryPage(query: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => unknown;
  /** How many pages are loaded: a page that arrives re-runs the effect even when a fast answer batched the "fetching" render away. */
  pageCount: number;
}) {
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, pageCount } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, pageCount]);
}

/**
 * CLIENT-SESSION-56: one member against every opponent, `GET /api/sessions/group/{groupId}[/seasons/{seasonId}]/h2h/members/{userId}/opponents`
 * (SESSION-76), loaded page by page until the list is complete. The member's side is the numbers' side; a member with no games gets an empty
 * list (200). A member who left the group or was deactivated is still read. `userId` `undefined` keeps it off.
 */
export function useHeadToHeadOpponents(
  groupId: number | undefined,
  userId: string | undefined,
  seasonId?: number,
): PagedState & { items: HeadToHeadOpponent[]; total: number } {
  const query = useInfiniteQuery({
    queryKey: groupStatisticsKeys.h2hOpponents(groupId ?? -1, userId ?? '', seasonId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<HeadToHeadOpponentsResponse>>(
        `${basePath(groupId as number, seasonId)}/h2h/members/${userId}/opponents`,
        { params: { page: pageParam, size: HEAD_TO_HEAD_PAGE_SIZE } },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => nextPage(last.total, pages.length),
    enabled: groupId !== undefined && userId !== undefined,
    retry: false,
  });
  useFetchEveryPage({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    fetchNextPage: query.fetchNextPage,
    pageCount: query.data?.pages.length ?? 0,
  });

  const first = query.data?.pages[0];
  return {
    items: (query.data?.pages ?? []).flatMap((page) => page.items),
    total: first?.total ?? 0,
    isComplete: first !== undefined && !query.hasNextPage && !query.isFetchingNextPage,
    isCompleting: first !== undefined && (query.hasNextPage || query.isFetchingNextPage),
    isPageError: query.isFetchNextPageError,
    isLoading: query.isLoading,
    isError: query.isError && first === undefined,
    error: query.error,
    refetch: () => void query.refetch(),
    loadRest: () => void query.fetchNextPage(),
  };
}

/**
 * CLIENT-SESSION-56: a member and a partner against every opposing pair, `GET .../h2h/members/{userId}/partners/{partnerId}/pairs` (SESSION-76,
 * doubles), loaded in full the same way. `capped` (from the first page) says the member's row is at its limit of 1,000 pair entries, so an old pair
 * may be missing. Off until a partner is chosen.
 */
export function useHeadToHeadPairs(
  groupId: number | undefined,
  userId: string | undefined,
  partnerId: string | undefined,
  seasonId?: number,
): PagedState & { items: HeadToHeadPair[]; total: number; capped: boolean } {
  const query = useInfiniteQuery({
    queryKey: groupStatisticsKeys.h2hPairs(groupId ?? -1, userId ?? '', partnerId ?? '', seasonId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<HeadToHeadPairsResponse>>(
        `${basePath(groupId as number, seasonId)}/h2h/members/${userId}/partners/${partnerId}/pairs`,
        { params: { page: pageParam, size: HEAD_TO_HEAD_PAGE_SIZE } },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => nextPage(last.total, pages.length),
    enabled: groupId !== undefined && userId !== undefined && partnerId !== undefined,
    retry: false,
  });
  useFetchEveryPage({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
    fetchNextPage: query.fetchNextPage,
    pageCount: query.data?.pages.length ?? 0,
  });

  const first = query.data?.pages[0];
  return {
    items: (query.data?.pages ?? []).flatMap((page) => page.items),
    total: first?.total ?? 0,
    capped: first?.capped ?? false,
    isComplete: first !== undefined && !query.hasNextPage && !query.isFetchingNextPage,
    isCompleting: first !== undefined && (query.hasNextPage || query.isFetchingNextPage),
    isPageError: query.isFetchNextPageError,
    isLoading: query.isLoading,
    isError: query.isError && first === undefined,
    error: query.error,
    refetch: () => void query.refetch(),
    loadRest: () => void query.fetchNextPage(),
  };
}
