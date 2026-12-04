import { useMemo } from 'react';
import { useSuggestedGroups } from '@/features/feed/hooks/useSuggestedGroups';
import type { SuggestedGroup } from '@/features/feed/types';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import type { SportKey } from '@/shared/types/sport';

export interface SuggestedGroupsData {
  groups: SuggestedGroup[];
  isLoading: boolean;
  /** The first page failed: the list shows its own retry. */
  isError: boolean;
  retry: () => void;
  hasMore: boolean;
  loadMore: () => void;
  isLoadingMore: boolean;
  /** A later page failed: the groups already shown stay, with a retry under the list. */
  isLoadMoreError: boolean;
}

/** What narrows the suggestions; the same shape for the section and the Join Group dialog. */
export interface SuggestedGroupsQuery {
  /** The sports to list (none = every sport). */
  sportKeys: SportKey[];
  /** A part of the group name; empty for the suggestions. */
  keyword: string;
  /** The place: the region, else the country, else everywhere (the server takes the narrower and never widens it). */
  countryId: number | null;
  regionId: number | null;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: the data of the Groups page's "Groups you may want to join" section and of the Join Group dialog (one endpoint,
 * B26). A sport key is sent as its catalog id; a sport that is not in the catalog yet makes the query wait (shown as loading) rather than
 * send an unfiltered request that would flash groups of other sports. Pages are flattened and a group id seen twice (the server pages by
 * number, so a list that shifts can repeat one) is shown once, in its first position.
 */
export function useSuggestedGroupsData(query: SuggestedGroupsQuery, enabled: boolean): SuggestedGroupsData {
  const byKey = useSportCatalogStore((state) => state.byKey);
  const sportIds = useMemo(
    () => query.sportKeys.map((key) => byKey.get(key)?.id).filter((id): id is number => id !== undefined),
    [query.sportKeys, byKey],
  );
  const isWaitingForSport = sportIds.length < query.sportKeys.length;
  const result = useSuggestedGroups(
    { keyword: query.keyword, sportIds, countryId: query.countryId, regionId: query.regionId },
    enabled && !isWaitingForSport,
  );
  const groups = useMemo(() => {
    const seen = new Set<number>();
    const unique: SuggestedGroup[] = [];
    for (const page of result.data?.pages ?? []) {
      for (const group of page.content) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        unique.push(group);
      }
    }
    return unique;
  }, [result.data]);
  const isFirstPageError = result.isError && !result.isFetchNextPageError;
  return {
    groups,
    isLoading: result.isPending && enabled,
    isError: isFirstPageError,
    retry: () => void result.refetch(),
    hasMore: result.hasNextPage,
    loadMore: () => void result.fetchNextPage(),
    isLoadingMore: result.isFetchingNextPage,
    isLoadMoreError: result.isFetchNextPageError,
  };
}
