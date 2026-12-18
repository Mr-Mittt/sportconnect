import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import type { ApiResponse } from '@/shared/types/api';
import type { GroupMemberStatisticsResponse } from '@/shared/types/groupStatistics';
import type { StatsEntry, StatsGroupKind } from '@/shared/types/statistics';
import { groupStatisticsKeys } from './groupStatisticsKeys';

/** How many pairs or partners one page holds (the server accepts 1 to 50). */
export const GROUP_MEMBER_STATISTICS_PAGE_SIZE = 20;

function listOf(page: GroupMemberStatisticsResponse, kind: StatsGroupKind): StatsEntry[] {
  return kind === 'pairs' ? page.pairs : page.partners;
}

/** `pairs` or `partners`, from the first page (whichever the member has any of); `null` for a sport with no grouping or no group yet. */
export function memberGroupKind(
  first: GroupMemberStatisticsResponse | undefined,
): StatsGroupKind | null {
  if (first === undefined) return null;
  if (first.partnersTotal > 0 || first.partners.length > 0) return 'partners';
  if (first.pairsTotal > 0 || first.pairs.length > 0) return 'pairs';
  return null;
}

/**
 * CLIENT-SESSION-65: one member's statistics in the group, `GET /api/sessions/group/{groupId}/stats/members/{userId}?page=&size=` (SESSION-73),
 * as an infinite query. The member, `totals`, `columns` and `asOf` are the same on every page, so they are read from the first one; the pairs or
 * partners (the sport has one grouping) are concatenated page by page until the list reaches its total, an empty page ending it. A member who
 * left the group or was deactivated is still shown (the group's history); a member with no row has `null` totals and empty lists. `userId`
 * `undefined` keeps it off. CLIENT-SESSION-68: with a `seasonId` it reads the member in **that season** (`.../seasons/{id}/stats/members/{userId}`).
 */
export function useGroupMemberStatistics(
  groupId: number | undefined,
  userId: string | undefined,
  seasonId?: number,
) {
  const query = useInfiniteQuery({
    queryKey: groupStatisticsKeys.member(groupId ?? -1, userId ?? '', seasonId),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<ApiResponse<GroupMemberStatisticsResponse>>(
        seasonId === undefined
          ? `/sessions/group/${groupId}/stats/members/${userId}`
          : `/sessions/group/${groupId}/seasons/${seasonId}/stats/members/${userId}`,
        { params: { page: pageParam, size: GROUP_MEMBER_STATISTICS_PAGE_SIZE } },
      );
      return response.data.data;
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const kind = memberGroupKind(pages[0]);
      if (kind === null) return undefined;
      const loaded = pages.reduce((sum, page) => sum + listOf(page, kind).length, 0);
      const total = kind === 'pairs' ? last.pairsTotal : last.partnersTotal;
      return listOf(last, kind).length === 0 || loaded >= total ? undefined : pages.length;
    },
    enabled: groupId !== undefined && userId !== undefined,
    retry: false,
  });

  const first = query.data?.pages[0];
  const kind = memberGroupKind(first);
  const rows = kind === null ? [] : (query.data?.pages ?? []).flatMap((page) => listOf(page, kind));
  const total =
    first === undefined || kind === null
      ? 0
      : kind === 'pairs'
        ? first.pairsTotal
        : first.partnersTotal;

  return {
    /** The first page: the member, totals, columns and `asOf`. */
    stats: first,
    kind,
    rows,
    total,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    isPageError: query.isFetchNextPageError,
    error: query.error,
    refetch: query.refetch,
  };
}
