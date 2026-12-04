import { sportKeyForId } from '@/features/feed/sportIdMap';
import type { SuggestedGroup } from '@/features/feed/types';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SuggestedGroupCard } from './SuggestedGroupCard';

/** Everything the "Groups you may want to join" section needs; one prop of `GroupDiscoveryPanel`. */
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
  onAskToJoin: (groupName: string) => void;
}

interface SuggestedGroupsSectionProps {
  suggestions: SuggestedGroupsViewModel;
  sportsByKey: Record<SportKey, SportProfile>;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-DISCOVERY-1: "Groups you may want to join", the last section of the All groups state. Hidden entirely when there is
 * nothing to show (not loading, not failed, no groups), the same convention as the Invitations and Join requests sections. A failed first
 * load shows an inline retry; a failed "Load more" keeps the groups already shown and puts its retry under them.
 */
export function SuggestedGroupsSection({
  suggestions,
  sportsByKey,
  i18nOverridePrefix,
}: SuggestedGroupsSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const { groups, isLoading, isError } = suggestions;
  if (!isLoading && !isError && groups.length === 0) return null;

  return (
    <section aria-label={t('discovery.suggested.title')} className="flex flex-col gap-2.5">
      <h2 className="text-2sm font-semibold text-text-primary">{t('discovery.suggested.title')}</h2>

      {isLoading && (
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      )}

      {isError && (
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
      )}

      {!isLoading && !isError && (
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
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={suggestions.isLoadingMore}
                onClick={suggestions.onLoadMore}
              >
                {t('discovery.suggested.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
