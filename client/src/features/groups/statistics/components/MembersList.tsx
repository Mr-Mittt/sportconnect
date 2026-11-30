import { useTranslation } from 'react-i18next';
import { LoadMoreButton } from '@/shared/components/stats/LoadMoreButton';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { StatsTable } from '@/shared/components/stats/StatsTable';
import type { GroupStatisticsMember } from '@/shared/types/groupStatistics';

interface MembersListProps {
  /** The group's own columns, in order. */
  columns: readonly string[];
  rows: GroupStatisticsMember[];
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
  /** A row opens that member's detail. */
  onOpenMember: (userId: string) => void;
}

/**
 * CLIENT-SESSION-65: the Members segment's list: one row per member with totals in the group's columns, most games first (the server's order),
 * in the shared statistics table (a card per row on a phone, a table from 640px). A row opens the member's detail. "n of total" says how
 * many are shown; Load more fetches the next page.
 */
export function MembersList({
  columns,
  rows,
  total,
  hasNextPage,
  isFetchingNextPage,
  isPageError,
  onLoadMore,
  onOpenMember,
}: MembersListProps) {
  const { t } = useTranslation('statistics');
  return (
    <section aria-label={t('group.membersTitle')}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{t('group.membersTitle')}</h3>
        <span className="text-2xs text-text-muted">
          {t('groups.count', { shown: rows.length, total })}
        </span>
      </div>
      <StatsTable
        columns={columns}
        subject="player"
        ariaLabel={t('group.membersTitle')}
        firstColumnLabel={t('group.membersTitle')}
        rows={rows.map((row) => ({
          key: row.member.id,
          who: <StatsPlayers players={[row.member]} />,
          values: row.values,
          onOpen: () => onOpenMember(row.member.id),
          openLabel: t('group.openMember', {
            name: row.member.fullName ?? t('groups.formerPlayer'),
          }),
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
