import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type {
  GroupStatisticsMember,
  GroupStatisticsResponse,
} from '@/shared/types/groupStatistics';
import { groupStatisticsKeys } from './groupStatisticsKeys';

/** How many members one page holds (the server accepts 1 to 50 and cuts a larger size to 50). */
export const GROUP_STATISTICS_PAGE_SIZE = 20;

/**
 * CLIENT-SESSION-65: a group's members' statistics, `GET /api/sessions/group/{groupId}/stats?page=&size=` (SESSION-73), as an infinite
 * query over its pages. There is no `sportId`: the sport is the group's. `columns` (the group's own list since SESSION-84) and `asOf` are read
 * from the first page. One row per current, active member who has a counted game, most games first; the pages are concatenated until Spring's
 * `last`. A non-member is a 403 `SESSION_GROUP_MEMBER_REQUIRED`; a group with no sport is a 400 `SESSION_SPORT_REQUIRED` (shown by the tab,
 * neither is retried). `enabled` keeps it off until the tab is open and the group's switch is on (a switched-off group still has its numbers,
 * which the tab shows too, so the caller decides).
 *
 * CLIENT-SESSION-68: with a `seasonId` it reads **a season's** members instead, `GET .../seasons/{id}/stats` (the same answer, through the season's own stat list).
 */
export function useGroupStatistics(
  groupId: number | undefined,
  enabled: boolean,
  seasonId?: number,
) {
  const query = useInfiniteQuery({
    queryKey: groupStatisticsKeys.members(groupId ?? -1, seasonId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<GroupStatisticsResponse>>(
        seasonId === undefined
          ? `/sessions/group/${groupId}/stats`
          : `/sessions/group/${groupId}/seasons/${seasonId}/stats`,
        {
          params: { page: pageParam, size: GROUP_STATISTICS_PAGE_SIZE },
        },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.members.last ? undefined : last.members.number + 1),
    enabled: enabled && groupId !== undefined,
    retry: false,
  });

  const first = query.data?.pages[0];
  const rows: GroupStatisticsMember[] = (query.data?.pages ?? []).flatMap(
    (page) => page.members.content,
  );

  return {
    /** The first page: the group's columns and `asOf`. */
    stats: first,
    /** The members loaded so far. */
    rows,
    /** How many members have a row in all. */
    total: first?.members.totalElements ?? 0,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    /** A failed page after the first: the rows already loaded stay. */
    isPageError: query.isFetchNextPageError,
    error: query.error,
    refetch: query.refetch,
  };
}
