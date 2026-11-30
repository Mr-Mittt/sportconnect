import { useTranslation } from 'react-i18next';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { StatsTable } from '@/shared/components/stats/StatsTable';
import type { StatsGroup } from '@/shared/types/statistics';
import type { StatsGroupKind } from '../useMyStatistics';
import { LoadMoreButton } from './LoadMoreButton';

interface StatsGroupListProps {
  kind: StatsGroupKind;
  columns: readonly string[];
  rows: StatsGroup[];
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
}

/**
 * CLIENT-SESSION-41: the player's pairs (a team of the sport's size, the player included) or partners (one teammate each), most
 * played first, in the shared statistics table. "n of total" says how many are shown; Load more fetches the next page. The `all` figures
 * are what the list shows (ranking and normal are in the totals).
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
          values: group.values.all,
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
