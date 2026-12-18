import { IconChevronRight, IconInfoCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { CountingFromLabel } from '@/shared/components/stats/CountingFromLabel';
import { ResetPendingNotice } from '@/shared/components/stats/ResetPendingNotice';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { isRecounting } from '@/shared/types/statsReset';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { useRefreshGroupSettings } from '@/features/groups/sessionConfig/hooks';
import { useGroupRankingRules } from '@/features/groups/sessionConfig/rankingHooks';
import { useBoardKind } from '../useBoardKind';
import { useLeaderboard } from '../useLeaderboard';
import { BoardError, BoardLoading, BoardNeverBuilt } from './BoardStates';
import { BuildNowButton } from './BuildNowButton';
import { KindPills } from './KindPills';
import { LeaderboardBoard } from './LeaderboardBoard';
import { RankingRulePopup } from './RankingRulePopup';
import { WiderBoardsModal } from './WiderBoardsModal';

interface GroupLeaderboardProps {
  groupId: number;
  /** The group's sport (for the wider boards); `null` when the group has none. */
  sportId: number | null | undefined;
  /** An owner or admin: sees "Build now". */
  canBuild: boolean;
  /** The group's own statistics switch is off: the last board built is shown and a note says it is not updated. */
  groupOff: boolean;
  /** An owner or admin's "Change" in the Ranking rule popup: opens the Settings tab on this kind's ranking part. */
  onChangeRanking?: (kind: LeaderboardKind) => void;
  /** CLIENT-SESSION-82: the date the group's reset counts from (`YYYY-MM-DD`), from the group's settings; shown as "Counting from" while the board is ready. */
  resetDate?: string | null;
}

/**
 * CLIENT-SESSION-42: the **Leaderboard segment** of the group's Statistics tab (`design-reference-leaderboard.html`, frame 1): when the board was
 * built and "built every night", the owner or admin's **Build now** with its countdown, the Single / Pairs switch, the board, a note that equal
 * entries share a rank, and the way to the wider boards (the region's and the country's, in a modal). A board never built is "No board yet".
 * While the group's switch is off the last board built stays readable (a note says it is not updated, and Build now is not offered).
 */
export function GroupLeaderboard({ groupId, sportId, canBuild, groupOff, onChangeRanking, resetDate }: GroupLeaderboardProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  // CLIENT-SESSION-71: the pill opens on the sport's own choice (`record.leaderboard`, fallback Single); the board waits for the schema
  const { kind, setKind, isReady } = useBoardKind(sportId);
  const [wideOpen, setWideOpen] = useState(false);
  const board = useLeaderboard({ type: 'group', groupId }, kind, isReady);
  const rankedAt = board.board?.rankedAt ?? null;
  const rules = useGroupRankingRules(groupId, true);
  const ownRule = rules.data?.find((rule) => rule.kind === kind) ?? null;
  // CLIENT-SESSION-82: the group's reset is being recounted: the server returns no entries, so a notice (and a Refresh) replaces the board
  const recounting = isRecounting(board.board?.resetState);
  const refreshSettings = useRefreshGroupSettings(groupId);

  let body;
  if (board.isLoading || !isReady) body = <BoardLoading />;
  else if (board.isError || board.board === undefined)
    body = <BoardError error={board.error} onRetry={() => void board.refetch()} />;
  else if (recounting)
    body = (
      <ResetPendingNotice
        onRefresh={() => {
          void board.refetch();
          refreshSettings();
        }}
        isRefreshing={board.isFetching}
      />
    );
  else if (rankedAt === null) body = <BoardNeverBuilt />;
  else
    body = (
      <>
        <LeaderboardBoard
          board={board.board}
          entries={board.entries}
          hasNextPage={board.hasNextPage}
          isFetchingNextPage={board.isFetchingNextPage}
          isPageError={board.isPageError}
          onLoadMore={() => void board.fetchNextPage()}
        />
        <p className="mt-2.5 text-2xs text-text-muted">{t('board.note')}</p>
      </>
    );

  return (
    <div data-testid="group-leaderboard">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <p className="text-2xs text-text-muted" data-testid="board-ranked-line">
          {board.board === undefined
            ? ''
            : rankedAt === null
              ? t('board.notRanked')
              : `${t('board.ranked', { date: formatUpdatedAt(rankedAt, locale) })} · ${t('board.builtNightly')}`}
        </p>
        <div className="flex items-start gap-2">
          <RankingRulePopup
            kind={kind}
            sort={board.board?.sort ?? []}
            own={ownRule}
            onChange={canBuild && onChangeRanking !== undefined ? () => onChangeRanking(kind) : undefined}
          />
          {canBuild && !groupOff && <BuildNowButton groupId={groupId} disabled={recounting} />}
        </div>
      </div>
      {groupOff && (
        <div className="border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary">
          <IconInfoCircle className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          <p>{t('board.groupOff')}</p>
        </div>
      )}
      <KindPills kind={kind} onChange={setKind} />
      {!recounting && <CountingFromLabel date={resetDate} />}
      {body}
      {sportId != null && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setWideOpen(true)}
            className="inline-flex cursor-pointer items-center gap-0.5 text-2sm text-text-accent focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
          >
            {t('board.wider')}
            <IconChevronRight className="size-3.5" aria-hidden="true" />
          </button>
          <WiderBoardsModal
            isOpen={wideOpen}
            onClose={() => setWideOpen(false)}
            sportId={sportId}
          />
        </div>
      )}
    </div>
  );
}
