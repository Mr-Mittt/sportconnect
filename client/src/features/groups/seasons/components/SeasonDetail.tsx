import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { SegmentTabs } from '../../statistics/components/SegmentTabs';
import { ChoiceDialog } from '../../sessionConfig/components/ChoiceDialog';
import { seasonErrorText } from '../seasonErrors';
import { useFinaliseSeason, useSeasonSessions, useUpdateSeasonLinks } from '../seasonHooks';
import { canChangeSessions, canFinaliseSeason, unfinishedSessions } from '../seasonRules';
import type { Season, SeasonSession } from '../types';
import { SeasonDetailHeader } from './SeasonDetailHeader';
import { SeasonLeaderboard } from './SeasonLeaderboard';
import { SeasonStatistics } from './SeasonStatistics';
import { SeasonSessionsList } from './SeasonSessionsList';
import { UnfinishedSessionsWarning } from './UnfinishedSessionsWarning';

type SeasonSegment = 'statistics' | 'leaderboard' | 'sessions';

interface SeasonDetailProps {
  groupId: number;
  season: Season;
  /** An owner or admin sees the actions and Remove; a member reads. */
  canManage: boolean;
  now: Date;
  onEdit: () => void;
  onCancel: () => void;
}

/**
 * CLIENT-SESSION-67 and 68: a season's detail: its header, the early-finalise warning, and below them the pills **Statistics** (the default), **Leaderboard** and **Sessions**; the Sessions section (the sessions in the season, newest first, with
 * Load more, and Remove for an owner or admin). Also the finalise flow: Finalise now in the header opens a confirmation that says what it does (counts the sessions
 * the engine has not counted yet and freezes the season), and the warning offers it too when sessions are still unfinished. The segments of the season's detail that
 * come after (statistics, board, thread, KPI) are CLIENT-SESSION-68 to 70.
 */
export function SeasonDetail({
  groupId,
  season,
  canManage,
  now,
  onEdit,
  onCancel,
}: SeasonDetailProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const list = useSeasonSessions(groupId, season.id, true);
  const finalise = useFinaliseSeason(groupId);
  const update = useUpdateSeasonLinks(groupId);
  const [isFinaliseOpen, setIsFinaliseOpen] = useState(false);
  const [isWarningHidden, setIsWarningHidden] = useState(false);
  const [removing, setRemoving] = useState<SeasonSession | null>(null);
  const [segment, setSegment] = useState<SeasonSegment>('statistics');

  const canFinalise = canManage && canFinaliseSeason(season);
  const unfinished = canFinalise ? unfinishedSessions(list.sessions) : [];
  const canRemove = canManage && canChangeSessions(season);
  const removeError = update.isError
    ? (seasonErrorText(t, update.error, [], locale) ??
      t('group.seasons.sessions.removeDialog.error'))
    : undefined;
  const finaliseError = finalise.isError
    ? (getCodedErrorMessage(finalise.error) ?? t('group.seasons.finalise.dialog.error'))
    : undefined;

  const closeFinalise = () => {
    finalise.reset();
    setIsFinaliseOpen(false);
  };
  const closeRemove = () => {
    update.reset();
    setRemoving(null);
  };

  return (
    <>
      <SeasonDetailHeader
        season={season}
        canManage={canManage}
        now={now}
        onEdit={onEdit}
        onCancel={onCancel}
        canFinalise={canFinalise}
        onFinalise={() => setIsFinaliseOpen(true)}
      />
      {unfinished.length > 0 && !isWarningHidden && (
        <UnfinishedSessionsWarning
          sessions={unfinished}
          onFinaliseAnyway={() => setIsFinaliseOpen(true)}
          onWait={() => setIsWarningHidden(true)}
        />
      )}
      <div className="border-hairline rounded-xl border-border bg-surface-2 p-3.5">
        <SegmentTabs
          segments={[
            { key: 'statistics', label: t('group.seasons.segments.statistics') },
            { key: 'leaderboard', label: t('group.seasons.segments.leaderboard') },
            { key: 'sessions', label: t('group.seasons.segments.sessions') },
          ]}
          active={segment}
          onChange={setSegment}
          ariaLabel={t('group.seasons.segments.ariaLabel')}
        />
        {segment === 'statistics' && <SeasonStatistics groupId={groupId} season={season} />}
        {segment === 'leaderboard' && (
          <SeasonLeaderboard groupId={groupId} season={season} canBuild={canManage} />
        )}
        {segment === 'sessions' && (
          <SeasonSessionsList
            mode={season.collectionMode}
            sessions={list.sessions}
            isLoading={list.isLoading}
            errorText={
              list.isError
                ? (getCodedErrorMessage(list.error) ?? t('group.seasons.sessions.loadError'))
                : undefined
            }
            onRetry={() => void list.refetch()}
            hasMore={list.hasNextPage}
            isFetchingMore={list.isFetchingNextPage}
            onLoadMore={() => void list.fetchNextPage()}
            canRemove={canRemove}
            frozen={!canChangeSessions(season)}
            removingId={update.isPending ? (removing?.sessionId ?? null) : null}
            onRemove={(session) => {
              update.reset();
              setRemoving(session);
            }}
          />
        )}
      </div>
      <ChoiceDialog
        isOpen={removing !== null}
        title={t('group.seasons.sessions.removeDialog.title', { name: season.name })}
        body={t('group.seasons.sessions.removeDialog.body', {
          title: removing?.title ?? t('group.seasons.sessions.untitled'),
        })}
        errorText={removeError}
        choices={[
          {
            key: 'back',
            label: t('group.seasons.sessions.removeDialog.back'),
            variant: 'outline',
            onSelect: closeRemove,
          },
          {
            key: 'confirm',
            label: t('group.seasons.sessions.removeDialog.confirm'),
            variant: 'danger',
            disabled: update.isPending,
            onSelect: () => {
              if (removing === null) return;
              update.mutate(
                { seasonId: season.id, payload: { remove: [removing.sessionId] } },
                { onSuccess: closeRemove },
              );
            },
          },
        ]}
        onClose={closeRemove}
      />
      <ChoiceDialog
        isOpen={isFinaliseOpen && canFinalise}
        title={t('group.seasons.finalise.dialog.title', { name: season.name })}
        body={t('group.seasons.finalise.dialog.body')}
        errorText={finaliseError}
        choices={[
          {
            key: 'back',
            label: t('group.seasons.finalise.dialog.back'),
            variant: 'outline',
            onSelect: closeFinalise,
          },
          {
            key: 'confirm',
            label: t('group.seasons.finalise.dialog.confirm'),
            variant: 'primary',
            disabled: finalise.isPending,
            onSelect: () => finalise.mutate(season.id, { onSuccess: closeFinalise }),
          },
        ]}
        onClose={closeFinalise}
      />
    </>
  );
}
