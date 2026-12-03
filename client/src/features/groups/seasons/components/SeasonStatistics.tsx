import { IconChartLine, IconClockHour4, IconUsers } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { MemberDetail } from '../../statistics/components/MemberDetail';
import { MembersList } from '../../statistics/components/MembersList';
import { useGroupStatistics } from '../../statistics/useGroupStatistics';
import { isFrozenSeason } from '../seasonRules';
import type { Season } from '../types';

interface SeasonStatisticsProps {
  groupId: number;
  season: Season;
}

/**
 * CLIENT-SESSION-68 (`design-reference-season.html`, the Statistics segment): the season's members' statistics, the group's Members segment through the
 * season's own endpoints (`GET .../seasons/{id}/stats`, `.../stats/members/{userId}`) and its own stat list: the same list (`MembersList`) and member detail
 * (`MemberDetail`), opened in place. A season that has not started has nothing yet, one that has counted nothing says so, and until the season is finalised a
 * note says the numbers trail a session's end by up to 24 hours. Any member reads.
 */
export function SeasonStatistics({ groupId, season }: SeasonStatisticsProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);
  const notStarted = season.status === 'SCHEDULED';
  const stats = useGroupStatistics(groupId, !notStarted, season.id);

  if (notStarted) {
    return (
      <StatsEmptyState
        icon={<IconChartLine className="size-6" aria-hidden="true" />}
        title={t('group.seasons.statistics.notStartedTitle')}
        hint={t('group.seasons.statistics.notStartedHint')}
      />
    );
  }
  if (openMemberId !== null) {
    return (
      <MemberDetail
        groupId={groupId}
        userId={openMemberId}
        seasonId={season.id}
        seasonName={season.name}
        onBack={() => setOpenMemberId(null)}
      />
    );
  }

  const lag = (text: string) =>
    isFrozenSeason(season) ? null : (
      <div
        className="border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary"
        data-testid="season-lag-note"
      >
        <IconClockHour4 className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
        <p>{text}</p>
      </div>
    );

  if (stats.isLoading) {
    return <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>;
  }
  if (stats.isError || stats.stats === undefined) {
    return (
      <div className="py-6 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {getCodedErrorMessage(stats.error) ?? t('group.seasons.statistics.error')}
        </p>
        <button
          type="button"
          className="mt-1 cursor-pointer text-2sm text-text-accent underline"
          onClick={() => void stats.refetch()}
        >
          {t('retry')}
        </button>
      </div>
    );
  }
  if (stats.rows.length === 0) {
    return (
      <>
        {lag(t('group.seasons.statistics.lag'))}
        <StatsEmptyState
          icon={<IconUsers className="size-6" aria-hidden="true" />}
          title={t('group.seasons.statistics.emptyTitle')}
          hint={t('group.seasons.statistics.emptyHint')}
        />
      </>
    );
  }
  return (
    <>
      {lag(
        stats.stats.asOf === null
          ? t('group.seasons.statistics.lag')
          : `${t('group.seasons.statistics.lag')} ${t('updated', { time: formatUpdatedAt(stats.stats.asOf, locale) })}`,
      )}
      <MembersList
        columns={stats.stats.columns}
        rows={stats.rows}
        total={stats.total}
        hasNextPage={stats.hasNextPage}
        isFetchingNextPage={stats.isFetchingNextPage}
        isPageError={stats.isPageError}
        onLoadMore={() => void stats.fetchNextPage()}
        onOpenMember={setOpenMemberId}
      />
    </>
  );
}
