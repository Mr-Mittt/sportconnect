import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { Button } from '@/shared/ui/button';
import type { HeadToHeadOpponent } from '@/shared/types/headToHead';
import { HeadToHeadLegend } from './HeadToHeadLegend';
import { HeadToHeadRow } from './HeadToHeadRow';

/** How many opponents show before "Show all". */
export const OPPONENTS_SHOWN = 10;

interface HeadToHeadOpponentsListProps {
  items: readonly HeadToHeadOpponent[];
  /** How many opponents the member has in all (the list may still be loading). */
  total: number;
  /** More pages are still coming. */
  isCompleting: boolean;
  /** A later page failed. */
  isPageError: boolean;
  onRetry: () => void;
  /** The signed-in user's id: that opponent's name is followed by "(You)". */
  meId?: string;
  /** The sport keeps draws: the legend names them. */
  hasDraws: boolean;
  /** Shows its own "Against opponents" heading: only when no pills name it (a sport with no partners). */
  withTitle?: boolean;
}

/**
 * CLIENT-SESSION-56: "Against opponents": the member's result against each opponent, most games first, the first 10 and "Show all (N)" for the rest
 * (every opponent is already loaded: the tiles need them all). Says so while the rest is still loading and offers a retry when a later page failed.
 */
export function HeadToHeadOpponentsList({
  items,
  total,
  isCompleting,
  isPageError,
  onRetry,
  meId,
  hasDraws,
  withTitle = false,
}: HeadToHeadOpponentsListProps) {
  const { t } = useTranslation('statistics');
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, OPPONENTS_SHOWN);
  return (
    <div data-testid="h2h-opponents">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        {withTitle ? (
          <h4 className="text-2sm font-semibold text-text-primary">{t('h2h.opponents.title')}</h4>
        ) : (
          <span />
        )}
        <span className="text-2xs text-text-muted">
          {t('h2h.opponents.count', { count: total })}
        </span>
      </div>
      <HeadToHeadLegend hasDraws={hasDraws} />
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((item) => (
          <HeadToHeadRow
            key={item.opponent.id}
            who={<StatsPlayers players={[item.opponent]} meId={meId} />}
            record={item.record}
          />
        ))}
      </ul>
      {items.length > OPPONENTS_SHOWN && (
        <div className="mt-2.5 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll
              ? t('h2h.opponents.showFewer')
              : t('h2h.opponents.showAll', { count: items.length })}
          </Button>
        </div>
      )}
      {isCompleting && !isPageError && (
        <p className="mt-2 text-2xs text-text-muted" role="status">
          {t('h2h.opponents.completing')}
        </p>
      )}
      {isPageError && (
        <div className="mt-2 flex flex-col items-center gap-1">
          <p role="alert" className="text-2xs text-text-danger">
            {t('h2h.opponents.restError')}
          </p>
          <button
            type="button"
            className="cursor-pointer text-2xs text-text-accent underline"
            onClick={onRetry}
          >
            {t('retry')}
          </button>
        </div>
      )}
    </div>
  );
}
