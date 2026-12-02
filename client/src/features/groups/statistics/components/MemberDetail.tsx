import { IconArrowLeft, IconChartLine } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { StatsGroupList } from '@/shared/components/stats/StatsGroupList';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { StatValue } from '@/shared/components/stats/StatValue';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { columnsFor, statColumnLabel } from '@/shared/lib/statsCatalog';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { useGroupMemberStatistics } from '../useGroupMemberStatistics';

interface MemberDetailProps {
  groupId: number;
  userId: string;
  onBack: () => void;
  /** CLIENT-SESSION-68: the member in this season (the season's own numbers) instead of in the group. */
  seasonId?: number;
}

const CARD = 'border-hairline rounded-xl border-border bg-surface-2 p-3.5';

/**
 * CLIENT-SESSION-65: one member's statistics in the group (`design-reference-statistics.html`, "Group, member detail"): a back button to the
 * list, the member and when their numbers were updated, their totals in the group's columns, and their partners or pairs (the sport's one
 * grouping) with Load more. A member who left the group or was deactivated is still shown (the group's history); a member with no counted game
 * has dashes and a note. Reads its own data and owns no shared state.
 */
export function MemberDetail({ groupId, userId, onBack, seasonId }: MemberDetailProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const detail = useGroupMemberStatistics(groupId, userId, seasonId);
  const stats = detail.stats;

  const back = (
    <button
      type="button"
      onClick={onBack}
      aria-label={t('group.backAria')}
      className="mb-2.5 inline-flex cursor-pointer items-center gap-1 rounded-md text-2sm text-text-accent focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
    >
      <IconArrowLeft className="size-4" aria-hidden="true" />
      {t('group.back')}
    </button>
  );

  if (detail.isLoading) {
    return (
      <div data-testid="member-detail">
        {back}
        <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>
      </div>
    );
  }
  if (detail.isError || stats === undefined) {
    return (
      <div data-testid="member-detail">
        {back}
        <div className="py-6 text-center">
          <p role="alert" className="text-2sm text-text-danger">
            {getCodedErrorMessage(detail.error) ?? t('group.memberError')}
          </p>
          <button
            type="button"
            className="mt-1 text-2sm text-text-accent underline"
            onClick={() => void detail.refetch()}
          >
            {t('retry')}
          </button>
        </div>
      </div>
    );
  }

  const columns = columnsFor(stats.columns, 'player');
  return (
    <div data-testid="member-detail" className="flex flex-col gap-3">
      <div>{back}</div>
      <section className={CARD} aria-label={stats.member.fullName ?? t('groups.formerPlayer')}>
        <div className="flex items-center justify-between gap-2">
          <StatsPlayers players={[stats.member]} />
          {stats.asOf !== null && (
            <span className="shrink-0 text-2xs text-text-muted">
              {t('updated', { time: formatUpdatedAt(stats.asOf, locale) })}
            </span>
          )}
        </div>
      </section>
      {stats.asOf === null && (
        <section className={CARD}>
          <StatsEmptyState
            icon={<IconChartLine className="size-6" aria-hidden="true" />}
            title={t('group.memberNoGame')}
          />
        </section>
      )}
      <section className={CARD} aria-label={t('group.totals')}>
        <h3 className="mb-2 text-sm font-semibold text-text-primary">{t('group.totals')}</h3>
        <dl>
          {columns.map((column) => (
            <div
              key={column}
              className="border-hairline-t flex items-center justify-between border-border py-1.5 text-2sm first:border-t-0"
              data-stat={column}
            >
              <dt className="text-text-secondary">{statColumnLabel(column)}</dt>
              <dd className="font-medium">
                <StatValue statKey={column} value={stats.totals[column]} />
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {detail.kind !== null && (
        <StatsGroupList
          kind={detail.kind}
          columns={stats.columns}
          rows={detail.rows}
          total={detail.total}
          hasNextPage={detail.hasNextPage}
          isFetchingNextPage={detail.isFetchingNextPage}
          isPageError={detail.isPageError}
          onLoadMore={() => void detail.fetchNextPage()}
        />
      )}
    </div>
  );
}
