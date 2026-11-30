import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type { PlayerStatisticsResponse, StatsGroup } from '@/shared/types/statistics';
import { statisticsKeys } from './statisticsKeys';

/** How many pairs or partners one page holds (the server accepts 1 to 50). */
export const STATISTICS_PAGE_SIZE = 20;

/** Which list a sport's grouping fills: a team (football: `pairs`), a teammate (badminton: `partners`), or none. */
export type StatsGroupKind = 'pairs' | 'partners';

/** The one filled list of a page and the number the player has in all. */
function listOf(page: PlayerStatisticsResponse, kind: StatsGroupKind): StatsGroup[] {
  return kind === 'pairs' ? page.pairs : page.partners;
}

/** `pairs` or `partners`, from the first page: whichever the player has any of; `null` for a sport with no grouping or no group yet. */
export function groupKindOf(first: PlayerStatisticsResponse | undefined): StatsGroupKind | null {
  if (first === undefined) return null;
  if (first.partnersTotal > 0 || first.partners.length > 0) return 'partners';
  if (first.pairsTotal > 0 || first.pairs.length > 0) return 'pairs';
  return null;
}

/**
 * CLIENT-SESSION-41: the signed-in player's statistics in one sport, `GET /api/stats/me?sportId=&page=&size=` (SESSION-73), as an
 * infinite query. The totals, `columns`, `scopes` and `asOf` are the same on every page, so they are read from the first one; the
 * pairs or partners (the sport has one grouping) are concatenated page by page until the list reaches its total. A missing or
 * deactivated sport is a 404 `SPORT_NOT_FOUND`, shown by the tab. `enabled` keeps it off until a sport is known.
 */
export function useMyStatistics(sportId: number | undefined) {
  const query = useInfiniteQuery({
    queryKey: statisticsKeys.mine(sportId ?? -1),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<PlayerStatisticsResponse>>('/stats/me', {
        params: { sportId, page: pageParam, size: STATISTICS_PAGE_SIZE },
      });
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const kind = groupKindOf(pages[0]);
      if (kind === null) return undefined;
      const loaded = pages.reduce((sum, page) => sum + listOf(page, kind).length, 0);
      const total = kind === 'pairs' ? last.pairsTotal : last.partnersTotal;
      // A page with nothing in it is the end, whatever the total says (a list that shrank while the pages were read).
      return listOf(last, kind).length === 0 || loaded >= total ? undefined : pages.length;
    },
    enabled: sportId !== undefined,
    retry: false,
  });

  const first = query.data?.pages[0];
  const kind = groupKindOf(first);
  const rows = kind === null ? [] : (query.data?.pages ?? []).flatMap((page) => listOf(page, kind));
  const total =
    first === undefined || kind === null
      ? 0
      : kind === 'pairs'
        ? first.pairsTotal
        : first.partnersTotal;

  return {
    /** The first page: totals, columns, places and `asOf`. */
    stats: first,
    kind,
    /** The pairs or partners loaded so far. */
    rows,
    total,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
    /** A failed page after the first one: the rows already loaded stay. */
    isPageError: query.isFetchNextPageError,
    error: query.error,
    refetch: query.refetch,
  };
}
