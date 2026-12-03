import { IconChartBarOff, IconChartLine, IconClockHour4 } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { useLocaleStore } from '@/app/localeStore';
import { sportIdForKey } from '@/features/feed/sportIdMap';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { StatsGroupList } from '@/shared/components/stats/StatsGroupList';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { WiderBoardsModal } from '@/features/leaderboard/components/WiderBoardsModal';
import type { StatsScope } from '@/shared/types/statistics';
import { useProfileActiveSport } from '../../useProfileActiveSport';
import { useMyGames } from '../useMyGames';
import { useMyStatistics } from '../useMyStatistics';
import { GamesHistory } from './GamesHistory';
import { PlacesCard } from './PlacesCard';
import { TotalsTable } from './TotalsTable';

const CARD = 'border-hairline rounded-xl border-border bg-surface-2 p-3.5';

/**
 * CLIENT-SESSION-41: the Profile's **Statistics** tab (`design-reference-statistics.html`, "My statistics"). It follows the Profile page's
 * active sport pill, so each of the player's sport profiles shows its own numbers: the totals (all, ranking, normal), the places the ranking
 * games were played, the pairs or partners and the games history. The sport's statistics switch decides what is there: with it off the
 * answer has no columns and the tab says so, while the history is still listed. A player with no counted game sees dashes and a note that
 * numbers trail a session by up to 24 hours. Self-contained: it reads its own data (TanStack Query) and owns no shared state.
 */
export function StatisticsTab() {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const { activeSport, isLoading: isSportLoading } = useProfileActiveSport();
  // CLIENT-SESSION-42: a place's board opens in a modal, for the Profile's active sport.
  const [boardScope, setBoardScope] = useState<StatsScope | null>(null);
  const sportId = activeSport !== undefined ? sportIdForKey(activeSport) : undefined;
  const mine = useMyStatistics(sportId);
  const history = useMyGames(sportId);

  if (sportId === undefined) {
    return (
      <p className="py-6 text-center text-2sm text-text-muted">
        {isSportLoading ? t('loading') : t('noSport')}
      </p>
    );
  }

  const stats = mine.stats;
  const updated =
    stats?.asOf != null ? t('updated', { time: formatUpdatedAt(stats.asOf, locale) }) : null;
  const lagHint = (
    <div
      className="border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary"
      data-testid="stats-lag-hint"
    >
      <IconClockHour4 className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <p>{t('lag')}</p>
    </div>
  );

  let summary: ReactNode;
  if (mine.isLoading) {
    summary = <p className="py-4 text-center text-2sm text-text-muted">{t('loading')}</p>;
  } else if (mine.isError || stats === undefined) {
    summary = (
      <div className="py-4 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {getCodedErrorMessage(mine.error) ?? t('error')}
        </p>
        <button
          type="button"
          className="mt-1 text-2sm text-text-accent underline"
          onClick={() => void mine.refetch()}
        >
          {t('retry')}
        </button>
      </div>
    );
  } else if (stats.columns.length === 0) {
    summary = (
      <StatsEmptyState
        icon={<IconChartBarOff className="size-6" aria-hidden="true" />}
        title={t('off.title')}
        hint={t('off.hint')}
      />
    );
  } else if (stats.asOf === null) {
    summary = (
      <>
        {lagHint}
        <StatsEmptyState
          icon={<IconChartLine className="size-6" aria-hidden="true" />}
          title={t('noGame.title')}
          hint={t('noGame.hint')}
        />
        <TotalsTable columns={stats.columns} totals={stats.totals} />
      </>
    );
  } else {
    summary = (
      <>
        {lagHint}
        <TotalsTable columns={stats.columns} totals={stats.totals} />
      </>
    );
  }

  const showDetails = stats !== undefined && stats.columns.length > 0 && stats.asOf !== null;

  return (
    <div className="@container" data-testid="statistics-tab">
      <WiderBoardsModal
        isOpen={boardScope !== null}
        onClose={() => setBoardScope(null)}
        sportId={sportId}
        place={
          boardScope === null
            ? undefined
            : { countryId: boardScope.countryId, regionId: boardScope.regionId }
        }
      />
      <div className="grid gap-3 @min-[56rem]:grid-cols-2 @min-[56rem]:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          <section className={CARD} aria-label={t('title')}>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t('title')}</h2>
              {updated !== null && <span className="text-2xs text-text-muted">{updated}</span>}
            </div>
            {summary}
          </section>
          {showDetails && <PlacesCard scopes={stats.scopes} onOpenBoard={setBoardScope} />}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {showDetails && mine.kind !== null && (
            <StatsGroupList
              kind={mine.kind}
              columns={stats.columns}
              rows={mine.rows.map((group) => ({
                players: group.players,
                values: group.values.all,
              }))}
              total={mine.total}
              hasNextPage={mine.hasNextPage}
              isFetchingNextPage={mine.isFetchingNextPage}
              isPageError={mine.isPageError}
              onLoadMore={() => void mine.fetchNextPage()}
            />
          )}
          <GamesHistory
            games={history.games}
            isLoading={history.isLoading}
            isError={history.isError && history.games.length === 0}
            hasNextPage={history.hasNextPage}
            isFetchingNextPage={history.isFetchingNextPage}
            isPageError={history.isPageError}
            onLoadMore={() => void history.fetchNextPage()}
            onRetry={() => void history.refetch()}
            currentUserId={currentUserId}
          />
        </div>
      </div>
    </div>
  );
}
