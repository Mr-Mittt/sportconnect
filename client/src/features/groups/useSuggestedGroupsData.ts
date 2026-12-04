import { useMemo } from 'react';
import { useSuggestedGroups } from '@/features/feed/hooks/useSuggestedGroups';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey } from '@/shared/types/sport';

export interface SuggestedGroupsData {
  groups: SuggestedGroup[];
  isLoading: boolean;
  /** The first page failed: the section shows its own retry. */
  isError: boolean;
  retry: () => void;
  hasMore: boolean;
  loadMore: () => void;
  isLoadingMore: boolean;
  /** A later page failed: the groups already shown stay, with a retry under the list. */
  isLoadMoreError: boolean;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: the data of the Groups page's "Groups you may want to join" section. `activeSport` is the page's own value:
 * a sport key sends that sport's id, `'all'` (a caller with no sport profile) sends none, so every sport is suggested. A sport that
 * has no id yet in the catalog makes the query wait (shown as loading) rather than send an unfiltered request that would flash groups of
 * other sports. Pages are flattened and a group id seen twice
 * (the server pages by number, so a list that shifts can repeat one) is shown once, in its first position.
 */
export function useSuggestedGroupsData(
  activeSport: SportKey | 'all',
  enabled: boolean,
): SuggestedGroupsData {
  const sportId = useSportCatalogStore((state) =>
    activeSport === 'all' ? undefined : state.byKey.get(activeSport)?.id,
  );
  const isWaitingForSport = activeSport !== 'all' && sportId === undefined;
  const query = useSuggestedGroups(sportId, enabled && !isWaitingForSport);
  const groups = useMemo(() => {
    const seen = new Set<number>();
    const result: SuggestedGroup[] = [];
    for (const page of query.data?.pages ?? []) {
      for (const group of page.content) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        result.push(group);
      }
    }
    return result;
  }, [query.data]);
  const isFirstPageError = query.isError && !query.isFetchNextPageError;
  return {
    groups,
    isLoading: query.isPending && enabled,
    isError: isFirstPageError,
    retry: () => void query.refetch(),
    hasMore: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    isLoadingMore: query.isFetchingNextPage,
    isLoadMoreError: query.isFetchNextPageError,
  };
}
