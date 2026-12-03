import { useTranslation } from 'react-i18next';
import type { StatsEntry, StatsGroupKind } from '@/shared/types/statistics';
import { LoadMoreButton } from './LoadMoreButton';
import { StatsPlayers } from './StatsPlayers';
import { StatsTable } from './StatsTable';

interface StatsGroupListProps {
  kind: StatsGroupKind;
  columns: readonly string[];
  rows: StatsEntry[];
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
}

/**
 * CLIENT-SESSION-41, shared with the group's member detail (CLIENT-SESSION-65): a player's pairs (a team of the sport's size, the player included) or partners (one teammate each), most
 * played first, in the shared statistics table. "n of total" says how many are shown; Load more fetches the next page. One map of values per row
 * (the profile passes its `all` figures: ranking and normal are in its totals).
 */
export function StatsGroupList({
  kind,
  columns,
  rows,
  total,
  hasNextPage,
  isFetchingNextPage,
  isPageError,
  onLoadMore,
}: StatsGroupListProps) {
  const { t } = useTranslation('statistics');
  const title = t(`groups.${kind}`);
  return (
    <section
      className="border-hairline rounded-xl border-border bg-surface-2 p-3.5"
      aria-label={title}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <span className="text-2xs text-text-muted">
          {t('groups.count', { shown: rows.length, total })}
        </span>
      </div>
      <StatsTable
        columns={columns}
        subject="combo"
        ariaLabel={title}
        firstColumnLabel={t(kind === 'pairs' ? 'groups.pair' : 'groups.partner')}
        rows={rows.map((group, index) => ({
          key: `${group.players.map((player) => player.id).join('-')}-${index}`,
          who: <StatsPlayers players={group.players} />,
          values: group.values,
        }))}
      />
      <LoadMoreButton
        hasNextPage={hasNextPage}
        isFetching={isFetchingNextPage}
        isError={isPageError}
        onLoadMore={onLoadMore}
      />
    </section>
  );
}
