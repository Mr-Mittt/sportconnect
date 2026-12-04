import { sportKeyForId } from '@/features/feed/sportIdMap';
import type { SuggestedGroup } from '@/features/feed/types';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SuggestedGroupCard } from './SuggestedGroupCard';

/** Everything a list of suggested groups needs; one prop of the section, of the discovery panel and of the Join Group dialog. */
export interface SuggestedGroupsViewModel {
  groups: SuggestedGroup[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoadingMore: boolean;
  isLoadMoreError: boolean;
  /** The name of the group whose join request is in flight, or null. */
  requestingGroupName: string | null;
  onAskToJoin: (group: SuggestedGroup) => void;
}

interface SuggestedGroupsListProps {
  suggestions: SuggestedGroupsViewModel;
  sportsByKey: Record<SportKey, SportProfile>;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: the body shared by the "Groups you may want to join" section and the Join Group dialog: skeletons while the first
 * page loads, an inline retry when it failed, the cards, and under them Load more (or, when a later page failed, a retry that keeps the groups
 * already shown). It renders nothing for an empty list: what an empty list means (hide the section, say "No groups found") is the parent's.
 */
export function SuggestedGroupsList({ suggestions, sportsByKey, i18nOverridePrefix }: SuggestedGroupsListProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { groups, isLoading, isError } = suggestions;
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }
  if (isError) {
    return (
      <div className="flex items-center gap-2">
        <p role="alert" className="text-2sm text-text-danger">
          {t('discovery.suggested.loadError')}
        </p>
        <button
          type="button"
          onClick={suggestions.onRetry}
          className="cursor-pointer rounded-lg border-hairline border-border px-2.5 py-1 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('retry')}
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-2.5">
        {groups.map((group) => {
          const sportKey = sportKeyForId(group.sportId);
          return (
            <SuggestedGroupCard
              key={group.id}
              group={group}
              ramp={sportKey !== undefined ? (sportsByKey[sportKey]?.colorRamp ?? '') : ''}
              isRequesting={suggestions.requestingGroupName === group.groupName}
              onAskToJoin={suggestions.onAskToJoin}
              i18nOverridePrefix={i18nOverridePrefix}
            />
          );
        })}
      </div>

      {suggestions.isLoadMoreError && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-2sm text-text-danger">
            {t('discovery.suggested.loadMoreError')}
          </p>
          <button
            type="button"
            onClick={suggestions.onLoadMore}
            className="cursor-pointer rounded-lg border-hairline border-border px-2.5 py-1 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('retry')}
          </button>
        </div>
      )}

      {suggestions.hasMore && !suggestions.isLoadMoreError && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" disabled={suggestions.isLoadingMore} onClick={suggestions.onLoadMore}>
            {t('discovery.suggested.loadMore')}
          </Button>
        </div>
      )}
    </>
  );
}
