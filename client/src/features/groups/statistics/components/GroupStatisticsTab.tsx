import { IconChartBarOff, IconClockHour4, IconUsers, IconUsersGroup } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { CountingFromLabel } from '@/shared/components/stats/CountingFromLabel';
import { ResetPendingNotice } from '@/shared/components/stats/ResetPendingNotice';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { getApiError } from '@/shared/lib/apiError';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { isGroupManager } from '@/shared/lib/groupRole';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { isRecounting } from '@/shared/types/statsReset';
import { useGroupSessionSettings, useRefreshGroupSettings } from '../../sessionConfig/hooks';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { GroupLeaderboard } from '@/features/leaderboard/components/GroupLeaderboard';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { LeaveSeasonDialog } from '../../seasons/components/LeaveSeasonDialog';
import { SeasonsSegment } from '../../seasons/components/SeasonsSegment';
import { useGroupStatistics } from '../useGroupStatistics';
import { MemberDetail } from './MemberDetail';
import { MembersList } from './MembersList';
import { SegmentTabs } from './SegmentTabs';

interface GroupStatisticsTabProps {
  groupId: number;
  /** `Group.currentUserRole`: an owner or admin gets the way to the settings when the group's switch is off. */
  currentUserRole: string | null | undefined;
  /** Opens the group's Settings tab (where the statistics switch and its confirmation live). */
  onOpenSettings: () => void;
  /** CLIENT-SESSION-62: the Leaderboard's "Change" (owner or admin): open the Settings tab on this kind's ranking part. */
  onChangeRanking?: (kind: LeaderboardKind) => void;
  /** The group's sport, for the wider boards of the Leaderboard segment (CLIENT-SESSION-42). */
  sportId?: number | null;
  /** CLIENT-SESSION-71: the segment the tab opens on (the right rail's leaderboard card "See all" opens the Leaderboard); the Members segment when absent. */
  initialSegment?: SegmentKey;
}

const CARD = 'border-hairline rounded-xl border-border bg-surface-2 p-3.5';

/** The segments: the members, the leaderboard (CLIENT-SESSION-42) and the seasons (CLIENT-SESSION-43). */
export type SegmentKey = 'members' | 'leaderboard' | 'seasons';

/**
 * CLIENT-SESSION-65: the group's **Statistics** tab (`design-reference-group-statistics-tab.html`). Today it holds the Members segment: a list of
 * the members with totals in the group's columns, and a member's detail opened from a row (page-local state, a back button). The group's switch
 * decides what is said (read from the settings answer, shared with the Settings tab): `null` = the sport has statistics off, `false` = the group
 * has them off (an owner or admin gets a link to the Settings tab; what was already counted stays listed), `true` = on. A non-member is
 * refused (403 `SESSION_GROUP_MEMBER_REQUIRED`) and a group with no sport has its own line (400 `SESSION_SPORT_REQUIRED`). Self-contained: it
 * reads its own data (TanStack Query) and keeps only which member is open.
 */
export function GroupStatisticsTab({
  groupId,
  currentUserRole,
  onOpenSettings,
  onChangeRanking,
  sportId,
  initialSegment,
}: GroupStatisticsTabProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const [segment, setSegment] = useState<SegmentKey>(initialSegment ?? 'members');
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);
  // CLIENT-SESSION-43: another pill while the season form holds unsaved changes asks "Leave without saving?" first.
  const seasonFormDirty = useSettingsDirtyStore((state) => state.dirty.seasonForm);
  const [pendingSegment, setPendingSegment] = useState<SegmentKey | null>(null);
  const settings = useGroupSessionSettings(groupId, true);
  const switchState = settings.data?.statisticsEnabled;
  // CLIENT-SESSION-82: the date the group's numbers count from (the reads carry only the state; the date is in the settings, shared with the Settings tab)
  const resetDate = settings.data?.statsReset?.resetDate ?? null;
  const refreshSettings = useRefreshGroupSettings(groupId);
  // Nothing is asked while the sport has statistics off (null) or the settings are not known yet; a switched-off group is still asked (what was counted stays shown).
  const stats = useGroupStatistics(groupId, switchState !== undefined && switchState !== null);

  // A sport with statistics off (null) has no board and no season either: only Members (and so no control) then. A season needs the sport's statistics, not the group's switch.
  const segments: Array<{ key: SegmentKey; label: string }> = [
    { key: 'members', label: t('group.segments.members') },
    ...(switchState === null
      ? []
      : [
          { key: 'leaderboard' as const, label: t('group.segments.leaderboard') },
          { key: 'seasons' as const, label: t('group.segments.seasons') },
        ]),
  ];
  const manager = isGroupManager(currentUserRole);

  const wrap = (content: React.ReactNode) => (
    <div className={CARD} data-testid="group-statistics-tab">
      <SegmentTabs
        segments={segments}
        active={segment}
        onChange={(key) => {
          if (segment === 'seasons' && key !== 'seasons' && seasonFormDirty) {
            setPendingSegment(key);
            return;
          }
          setSegment(key);
          setOpenMemberId(null);
        }}
        ariaLabel={t('group.segments.ariaLabel')}
      />
      {content}
      <LeaveSeasonDialog
        isOpen={pendingSegment !== null}
        onStay={() => setPendingSegment(null)}
        onLeave={() => {
          if (pendingSegment !== null) {
            setSegment(pendingSegment);
            setOpenMemberId(null);
          }
          setPendingSegment(null);
        }}
      />
    </div>
  );

  if (settings.isLoading)
    return wrap(<p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>);
  if (settings.isError || switchState === undefined) {
    return wrap(
      <div className="py-6 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {getCodedErrorMessage(settings.error) ?? t('group.error')}
        </p>
        <button
          type="button"
          className="mt-1 text-2sm text-text-accent underline"
          onClick={() => void settings.refetch()}
        >
          {t('retry')}
        </button>
      </div>,
    );
  }
  if (switchState === null) {
    return wrap(
      <StatsEmptyState
        icon={<IconChartBarOff className="size-6" aria-hidden="true" />}
        title={t('group.off.sportTitle')}
        hint={t('group.off.sportHint')}
      />,
    );
  }

  if (segment === 'leaderboard') {
    return wrap(
      <GroupLeaderboard
        groupId={groupId}
        sportId={sportId}
        canBuild={manager}
        groupOff={switchState === false}
        onChangeRanking={onChangeRanking}
        resetDate={resetDate}
      />,
    );
  }

  if (segment === 'seasons') {
    return wrap(<SeasonsSegment groupId={groupId} canManage={manager} />);
  }

  const offNotice =
    switchState === false ? (
      <StatsEmptyState
        icon={<IconChartBarOff className="size-6" aria-hidden="true" />}
        title={t('group.off.groupTitle')}
        hint={manager ? t('group.off.groupAdminHint') : t('group.off.groupMemberHint')}
        action={
          manager ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="h-8 cursor-pointer rounded-lg bg-accent-solid px-3 text-2sm text-surface-2 focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
            >
              {t('group.off.goToSettings')}
            </button>
          ) : undefined
        }
      />
    ) : null;

  if (openMemberId !== null) {
    return wrap(
      <MemberDetail groupId={groupId} userId={openMemberId} onBack={() => setOpenMemberId(null)} resetDate={resetDate} />,
    );
  }

  let body: React.ReactNode;
  const apiError = stats.isError ? getApiError(stats.error) : null;
  if (stats.isLoading) {
    body = <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>;
  } else if (isRecounting(stats.stats?.resetState)) {
    // CLIENT-SESSION-82: no members are returned while the reset is recounted
    body = (
      <ResetPendingNotice
        onRefresh={() => {
          void stats.refetch();
          refreshSettings();
        }}
        isRefreshing={stats.isFetching}
      />
    );
  } else if (apiError !== null && apiError.code === 'SESSION_SPORT_REQUIRED') {
    body = (
      <StatsEmptyState
        icon={<IconUsersGroup className="size-6" aria-hidden="true" />}
        title={t('group.noSport.title')}
        hint={t('group.noSport.hint')}
      />
    );
  } else if (stats.isError || stats.stats === undefined) {
    body = (
      <div className="py-6 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {getCodedErrorMessage(stats.error) ?? t('group.error')}
        </p>
        <button
          type="button"
          className="mt-1 text-2sm text-text-accent underline"
          onClick={() => void stats.refetch()}
        >
          {t('retry')}
        </button>
      </div>
    );
  } else if (stats.rows.length === 0) {
    body = (
      <>
        {lagHint(t('lag'))}
        <StatsEmptyState
          icon={<IconUsers className="size-6" aria-hidden="true" />}
          title={t('group.noGame.title')}
          hint={t('group.noGame.hint')}
        />
      </>
    );
  } else {
    body = (
      <>
        {lagHint(
          stats.stats.asOf === null
            ? t('lag')
            : `${t('lag')} ${t('updated', { time: formatUpdatedAt(stats.stats.asOf, locale) })}`,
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

  return wrap(
    <>
      {offNotice}
      {!isRecounting(stats.stats?.resetState) && <CountingFromLabel date={resetDate} />}
      {body}
    </>,
  );
}

function lagHint(text: string) {
  return (
    <div
      className="border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary"
      data-testid="stats-lag-hint"
    >
      <IconClockHour4 className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}
