import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type { StatsGame, StatsGamesPage } from '@/shared/types/statistics';
import { statisticsKeys } from './statisticsKeys';

/** How many games one page of the history holds (the server accepts 1 to 50). */
export const GAMES_PAGE_SIZE = 20;

/**
 * CLIENT-SESSION-41: the signed-in player's counted games in one sport, newest first, `GET /api/stats/me/games?sportId=&cursor=&size=`
 * (SESSION-73). The cursor is the last record id of the previous page (`nextCursor`), not an offset, so a game counted between two
 * pages is never repeated or skipped; it is `null` on the last page. A page can hold fewer than `size` games and still have a cursor
 * (a pointer whose record is gone is skipped), so the end is `nextCursor === null`, never a short page. The history stays readable
 * while the sport's statistics switch is off.
 */
export function useMyGames(sportId: number | undefined) {
  const query = useInfiniteQuery({
    queryKey: statisticsKeys.myGames(sportId ?? -1),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<StatsGamesPage>>('/stats/me/games', {
        params: {
          sportId,
          size: GAMES_PAGE_SIZE,
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
      });
      return response.data.data;
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: sportId !== undefined,
    retry: false,
  });

  const games: StatsGame[] = (query.data?.pages ?? []).flatMap((page) => page.games);

  return {
    games,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isError: query.isError,
    /** A failed page after the first one: the games already loaded stay. */
    isPageError: query.isFetchNextPageError,
    refetch: query.refetch,
  };
}
