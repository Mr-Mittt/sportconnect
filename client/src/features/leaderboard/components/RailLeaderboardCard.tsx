import { IconChevronRight } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { cn } from '@/shared/lib/utils';
import { Skeleton } from '@/shared/ui/skeleton';
import type { LeaderboardEntry } from '@/shared/types/leaderboard';
import type { RailStatus } from '../useRailLeaderboardData';
import { BoardPlayers } from './BoardPlayers';
import { RankBadge } from './RankBadge';
import { RankChange } from './RankChange';

interface RailLeaderboardCardProps {
  status: RailStatus;
  /** "Sunday Smashers · Group board" or "Badminton · Ha Noi · Region board". */
  subtitle: string;
  rows: LeaderboardEntry[];
  /** The caller's own entry when it is not among `rows`: pinned under a dashed divider. */
  pinned: LeaderboardEntry | null;
  isMine: (entry: LeaderboardEntry) => boolean;
  meId: string | undefined;
  /** The error of a failed read (a coded one is shown from the client's own copy). */
  error?: unknown;
  onRetry: () => void;
  /** "See all": the full board. Absent when there is nowhere to go. */
  onSeeAll?: () => void;
}

const entryKey = (entry: LeaderboardEntry) => entry.players.map((player) => player.id).join('+');

/**
 * CLIENT-SESSION-71 (`design-reference-leaderboard.html`, section 3): the right rail's **Leaderboard** card. A header (the title and which board it
 * is), the top rows (rank, name, the move since the last build), the caller's own row highlighted (a dashed divider and the row again when the
 * caller is outside the rows), and "See all". Presentational: the board and its state come from `useRailLeaderboardData`. Every state keeps the
 * card's header, so the section never disappears: loading is skeleton rows, an error has a retry, an empty board says so.
 */
export function RailLeaderboardCard({
  status,
  subtitle,
  rows,
  pinned,
  isMine,
  meId,
  error,
  onRetry,
  onSeeAll,
}: RailLeaderboardCardProps) {
  const { t } = useTranslation('statistics');

  const row = (entry: LeaderboardEntry, key: string) => (
    <li
      key={key}
      className={cn(
        'flex min-w-0 items-center gap-2 border-t border-border py-1.5 first:border-t-0',
        isMine(entry) && '-mx-2 rounded-lg border-t-0 bg-bg-accent px-2',
      )}
      data-me={isMine(entry) ? 'true' : undefined}
      data-testid="rail-row"
    >
      <RankBadge rank={entry.rank} />
      <BoardPlayers players={entry.players} meId={meId} />
      <RankChange rank={entry.rank} prevRank={entry.prevRank} />
    </li>
  );

  let body;
  if (status === 'loading') {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true" data-testid="rail-loading">
        {[1, 2, 3, 4, 5].map((n) => (
          <Skeleton key={n} className="h-5 w-full" />
        ))}
      </div>
    );
  } else if (status === 'error') {
    body = (
      <div className="flex flex-col items-start gap-1.5 py-1">
        <p role="alert" className="text-xs text-text-danger">
          {getCodedErrorMessage(error) ?? t('rail.error')}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="cursor-pointer rounded border-hairline border-border px-2.5 py-1 text-xs font-medium text-text-secondary focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
        >
          {t('retry')}
        </button>
      </div>
    );
  } else if (status === 'noSport') {
    body = (
      <EmptyHint size="xs" className="py-2">
        {t('rail.noSport')}
      </EmptyHint>
    );
  } else if (status === 'noPlace') {
    body = (
      <EmptyHint size="xs" className="py-2">
        {t('wide.noPlace')}
      </EmptyHint>
    );
  } else if (status === 'empty') {
    body = (
      <EmptyHint size="xs" className="py-2">
        {t('rail.empty')}
      </EmptyHint>
    );
  } else {
    body = (
      <>
        <ol className="flex flex-col" aria-label={t('rail.listAria')}>
          {rows.map((entry, index) => row(entry, `${entryKey(entry)}-${index}`))}
        </ol>
        {pinned !== null && (
          <>
            <div
              role="separator"
              aria-label={t('board.pinned')}
              className="my-1 border-t border-dashed border-border-strong"
            />
            <ol className="flex flex-col">{row(pinned, 'pinned')}</ol>
          </>
        )}
        {onSeeAll !== undefined && (
          <div className="mt-2 text-right">
            <button
              type="button"
              onClick={onSeeAll}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded text-xs font-medium text-text-accent focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
            >
              {t('rail.seeAll')}
              <IconChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <section
      aria-label={t('rail.ariaLabel')}
      className="border-hairline rounded-xl border-border bg-surface-2 p-3.5"
      data-testid="rail-leaderboard"
    >
      <h2 className="text-2sm font-medium text-text-primary">{t('rail.title')}</h2>
      <p className="mb-2 truncate text-2xs text-text-muted" data-testid="rail-subtitle">
        {subtitle}
      </p>
      {body}
    </section>
  );
}
