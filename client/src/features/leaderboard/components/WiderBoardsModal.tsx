import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { CopyLinkButton } from '@/shared/components/CopyLinkButton';
import { boardLink } from '@/shared/lib/shareLinks';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { cn } from '@/shared/lib/utils';
import { formatUpdatedAt } from '@/shared/lib/statsFormat';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import type { LeaderboardScope } from '@/shared/types/leaderboard';
import { useBoardKind } from '../useBoardKind';
import { useLeaderboard } from '../useLeaderboard';
import { BoardError, BoardLoading, BoardNeverBuilt } from './BoardStates';
import { KindPills } from './KindPills';
import { LeaderboardBoard } from './LeaderboardBoard';

/** A place a board is asked for. `regionId` null is the whole country. */
export interface BoardPlace {
  countryId: number;
  regionId: number | null;
}

interface WiderBoardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The sport of the boards: the page's active sport (a Profile place row) or the group's sport. */
  sportId: number | undefined;
  /** A specific place (a Profile place row). Without it the modal offers the caller's own region and country. */
  place?: BoardPlace;
}

type ScopeKey = 'region' | 'country';

/**
 * CLIENT-SESSION-42 (owner, 2026-12-01: a modal, not a page): the region and country boards of one sport (`design-reference-leaderboard.html`,
 * frame 2, without the sport pills: the sport is the page's active one). Opened from a place row of the Profile statistics it shows that
 * place's board; opened from the group board it offers **My region** and **My country** from the caller's profile (a caller with no region sees
 * the country's board and a line asking to add the region; with no country, a line asking to add it). Single / Pairs, the board, cursor paging.
 * No Build now here: these boards are built every night.
 */
export function WiderBoardsModal({ isOpen, onClose, sportId, place }: WiderBoardsModalProps) {
  const { t } = useTranslation('statistics');
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[85vh] w-[calc(100%-2rem)] max-w-[40rem] overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogTitle>{t('wide.title')}</DialogTitle>
        {isOpen && sportId !== undefined && <WiderBoardsBody sportId={sportId} place={place} />}
      </DialogContent>
    </Dialog>
  );
}

function WiderBoardsBody({ sportId, place }: { sportId: number; place?: BoardPlace }) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const profile = useMyProfile();
  const [scopeKey, setScopeKey] = useState<ScopeKey>('region');
  // CLIENT-SESSION-71: the pill opens on the sport's own choice (`record.leaderboard`, fallback Single); the board waits for the schema
  const { kind, setKind, isReady } = useBoardKind(sportId);

  const mine: BoardPlace | null =
    profile.data?.countryId != null
      ? { countryId: profile.data.countryId, regionId: profile.data.regionId ?? null }
      : null;
  const hasRegion = mine?.regionId != null;
  // A specific place wins; otherwise my region (when I have one) or my country.
  const chosenKey: ScopeKey = place !== undefined ? 'country' : hasRegion ? scopeKey : 'country';
  const target: BoardPlace | null =
    place ?? (mine === null ? null : chosenKey === 'region' ? mine : { ...mine, regionId: null });

  let scope: LeaderboardScope | undefined;
  if (target !== null) {
    scope =
      target.regionId !== null
        ? { type: 'region', regionId: target.regionId, sportId }
        : { type: 'country', countryId: target.countryId, sportId };
  }
  const board = useLeaderboard(scope, kind, isReady);
  const placeName = usePlaceName(target?.countryId ?? null, target?.regionId ?? null);
  const rankedAt = board.board?.rankedAt ?? null;

  if (place === undefined && profile.isLoading) return <BoardLoading />;
  if (target === null) {
    return <p className="py-6 text-center text-2sm text-text-muted">{t('wide.noPlace')}</p>;
  }

  let body;
  if (board.isLoading || !isReady) body = <BoardLoading />;
  else if (board.isError || board.board === undefined)
    body = <BoardError error={board.error} onRetry={() => void board.refetch()} />;
  else if (rankedAt === null) body = <BoardNeverBuilt title={t('wide.emptyTitle')} />;
  else
    body = (
      <LeaderboardBoard
        board={board.board}
        entries={board.entries}
        hasNextPage={board.hasNextPage}
        isFetchingNextPage={board.isFetchingNextPage}
        isPageError={board.isPageError}
        onLoadMore={() => void board.fetchNextPage()}
      />
    );

  return (
    <div data-testid="wider-boards">
      <p className="mb-3 flex items-center justify-center gap-2 text-center text-2xs text-text-muted">
        <span>
          {placeName}
          {rankedAt !== null &&
            ` · ${t('board.ranked', { date: formatUpdatedAt(rankedAt, locale) })}`}
        </span>
        {/* CLIENT-SHARE-2 */}
        <CopyLinkButton
          getUrl={() =>
            target.regionId !== null
              ? boardLink('regions', target.regionId, sportId, target.countryId)
              : boardLink('countries', target.countryId, sportId)
          }
        />
      </p>
      {place === undefined && (
        <div
          role="group"
          aria-label={t('wide.scopeAria')}
          className="mb-3 flex flex-wrap justify-center gap-1.5"
          data-testid="scope-pills"
        >
          {hasRegion && (
            <ScopePill
              label={t('wide.myRegion')}
              active={chosenKey === 'region'}
              onClick={() => setScopeKey('region')}
            />
          )}
          <ScopePill
            label={t('wide.myCountry')}
            active={chosenKey === 'country'}
            onClick={() => setScopeKey('country')}
          />
        </div>
      )}
      {place === undefined && !hasRegion && (
        <p className="mb-3 text-center text-2xs text-text-secondary" data-testid="no-region">
          {t('wide.noRegion')}
        </p>
      )}
      <KindPills kind={kind} onChange={setKind} />
      {body}
      <p className="mt-2.5 text-2xs text-text-muted">{t('wide.note')}</p>
    </div>
  );
}

function ScopePill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'border-hairline cursor-pointer rounded-full border-border-strong px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
        active
          ? 'border-border-accent bg-bg-accent font-medium text-text-accent'
          : 'bg-surface-2 text-text-secondary hover:bg-surface-1',
      )}
    >
      {label}
    </button>
  );
}
