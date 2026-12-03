import { IconClockHour4, IconInfoCircle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import {
  BoardError,
  BoardLoading,
  BoardNeverBuilt,
} from '@/features/leaderboard/components/BoardStates';
import { BuildNowButton } from '@/features/leaderboard/components/BuildNowButton';
import { KindPills } from '@/features/leaderboard/components/KindPills';
import { LeaderboardBoard } from '@/features/leaderboard/components/LeaderboardBoard';
import { useBoardKind } from '@/features/leaderboard/useBoardKind';
import { useLeaderboard } from '@/features/leaderboard/useLeaderboard';
import { isFrozenSeason } from '../seasonRules';
import type { Season } from '../types';

interface SeasonLeaderboardProps {
  groupId: number;
  season: Season;
  /** An owner or admin: sees "Build now" (not once the season is finalised or cancelled: its last board stays). */
  canBuild: boolean;
}

const NOTE =
  'border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-2xs text-text-secondary';

/**
 * CLIENT-SESSION-68 (`design-reference-season.html`, the Leaderboard segment): the season's board, built by the nightly ranking job and once right after a
 * finalise, through the season's own endpoint (`GET .../seasons/{id}/leaderboard`) and the board of CLIENT-SESSION-42. When it was built, Build now for an owner or
 * admin (the same one-hour cooldown, its own countdown), the Single / Pairs switch, and a note by status. **`initRank`** is shown only on a **finalised** season that
 * started from the group's ranks, and only for a subject that has one: the arrow is the move since the season started and each row says "Started: #N";
 * every other season's arrow is the move since the last build. A season that has counted nothing, or has not started, has no board yet (not an error).
 */
export function SeasonLeaderboard({ groupId, season, canBuild }: SeasonLeaderboardProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  // CLIENT-SESSION-71: the pill opens on the sport's own choice (`record.leaderboard`, fallback Single); the board waits for the schema
  const { kind, setKind, isReady } = useBoardKind(season.sportId);
  const notStarted = season.status === 'SCHEDULED';
  const frozen = isFrozenSeason(season);
  const finalised = season.status === 'FINALISED';
  const board = useLeaderboard(
    { type: 'season', groupId, seasonId: season.id },
    kind,
    !notStarted && isReady,
  );
  const rankedAt = board.board?.rankedAt ?? null;
  const sinceStart = finalised && season.inheritRanks;

  if (notStarted) {
    return (
      <BoardNeverBuilt
        title={t('board.emptyTitle')}
        hint={t('group.seasons.board.notStartedHint')}
      />
    );
  }

  let body;
  if (board.isLoading || !isReady) body = <BoardLoading />;
  else if (board.isError || board.board === undefined)
    body = <BoardError error={board.error} onRetry={() => void board.refetch()} />;
  else if (rankedAt === null)
    body = (
      <BoardNeverBuilt title={t('board.emptyTitle')} hint={t('group.seasons.board.emptyHint')} />
    );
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
          sinceStart={sinceStart}
        />
        <p className="mt-2.5 text-2xs text-text-muted">{t('board.note')}</p>
      </>
    );

  const note = finalised ? (
    <div className={NOTE} data-testid="season-board-note">
      <IconInfoCircle className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <p>
        {season.inheritRanks
          ? t('group.seasons.board.sinceStartNote')
          : t('group.seasons.board.noInheritNote')}
      </p>
    </div>
  ) : frozen ? null : (
    <div className={NOTE} data-testid="season-board-note">
      <IconClockHour4 className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <p>{t('group.seasons.statistics.lag')}</p>
    </div>
  );

  return (
    <div data-testid="season-leaderboard">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <p className="text-2xs text-text-muted" data-testid="board-ranked-line">
          {board.board === undefined || rankedAt === null
            ? ''
            : frozen
              ? t('group.seasons.board.finalRanked', { date: formatUpdatedAt(rankedAt, locale) })
              : `${t('board.ranked', { date: formatUpdatedAt(rankedAt, locale) })} · ${t('board.builtNightly')}`}
        </p>
        {canBuild && !frozen && <BuildNowButton groupId={groupId} seasonId={season.id} />}
      </div>
      {note}
      <KindPills kind={kind} onChange={setKind} />
      {body}
    </div>
  );
}
