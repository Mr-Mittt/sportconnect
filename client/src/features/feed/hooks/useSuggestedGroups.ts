import { useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '@/app/apiClient';
import { getNextPageParam } from '../pagination';
import { feedKeys } from '../queryKeys';
import type { PagedApiResponse, SuggestedGroup, SuggestedGroupsFilters } from '../types';

export const SUGGESTED_GROUPS_PAGE_SIZE = 10;

/**
 * Wraps GET /api/groups/suggested (B26): public groups the caller is not in, with no pending request or invitation, that are not full, the
 * ones with an active broadcast first (newest broadcast first), then the newest groups. One endpoint for the Groups page's "Groups you may
 * want to join" section and the Join Group dialog's search: `filters` are all optional (a keyword on the name, sports, and the place: the
 * region, else the country; the server takes the narrower and never widens it). Paged by page number like the other feeds; because the
 * server pages by number, a group can repeat across two pages when the list shifts between requests: the caller drops duplicates
 * (`useSuggestedGroupsData`). `sportIds` goes as repeated bare keys (`apiClient`'s `paramsSerializer`), as for the older public search.
 */
export function useSuggestedGroups(filters: SuggestedGroupsFilters, enabled = true) {
  const keyword = filters.keyword?.trim() ?? '';
  const sportIds = filters.sportIds !== undefined && filters.sportIds.length > 0 ? filters.sportIds : undefined;
  return useInfiniteQuery({
    queryKey: feedKeys.suggestedGroups({ ...filters, keyword, sportIds }),
    queryFn: async ({ pageParam }) => {
      const response = await apiClient.get<PagedApiResponse<SuggestedGroup>>('/groups/suggested', {
        params: {
          ...(keyword !== '' ? { keyword } : {}),
          ...(sportIds !== undefined ? { sportIds } : {}),
          ...(filters.countryId != null ? { countryId: filters.countryId } : {}),
          ...(filters.regionId != null ? { regionId: filters.regionId } : {}),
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
