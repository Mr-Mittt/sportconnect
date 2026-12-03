import { IconMoodSad, IconTrophy } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import type { HeadToHeadOpponent } from '@/shared/types/headToHead';
import { mostLostTo, mostWonAgainst } from '../headToHeadTiles';

interface HeadToHeadTilesProps {
  /** Every opponent loaded so far. */
  opponents: readonly HeadToHeadOpponent[];
  /**
   * `loading` while pages are still coming (both are computed over the whole list, so they wait), `ready` once the list is complete,
   * `unavailable` when a later page failed (an en dash: a half list would name the wrong opponent).
   */
  status: 'loading' | 'ready' | 'unavailable';
  /** The member whose side the numbers are from, for "has not won against anyone yet". */
  memberName: string;
}

function Half({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center gap-1 text-2xs tracking-wide text-text-muted uppercase">
        {icon}
        {label}
      </div>
      {children}
    </div>
  );
}

/**
 * CLIENT-SESSION-56: one card above the head-to-head views with two halves: "Most won against" (the opponent the member has beaten most) and "Most lost to"
 * (the one who has beaten them most). Both are computed on the client over the complete list (`headToHeadTiles.ts`), so they show "Loading..." until every
 * page is in. The halves sit side by side from a 520px-wide card on and stack, with a divider, below that.
 */
export function HeadToHeadTiles({ opponents, status, memberName }: HeadToHeadTilesProps) {
  const { t } = useTranslation('statistics');
  const won = status === 'ready' ? mostWonAgainst(opponents) : null;
  const lost = status === 'ready' ? mostLostTo(opponents) : null;
  const waiting = (
    <p className="text-2sm text-text-muted" role={status === 'loading' ? 'status' : undefined}>
      {status === 'loading' ? t('h2h.tiles.loading') : '–'}
    </p>
  );
  return (
    <div
      className="border-hairline grid gap-3 rounded-lg border-border bg-surface-0 px-3 py-2.5 @[520px]:grid-cols-2 @[520px]:gap-6"
      data-testid="h2h-tiles"
    >
      <Half
        icon={<IconTrophy className="size-3.5" aria-hidden="true" />}
        label={t('h2h.tiles.won')}
      >
        {status !== 'ready' ? (
          waiting
        ) : won === null ? (
          <p className="text-2sm text-text-muted" data-testid="h2h-tile-no-wins">
            {t('h2h.tiles.noWins', { name: memberName })}
          </p>
        ) : (
          <>
            <StatsPlayers players={[won.opponent]} />
            <p className="mt-1.5 text-lg font-semibold tabular-nums" data-testid="h2h-tile-won">
              {won.record.wins} {t('h2h.won')}
              <span className="ml-1 text-2xs font-normal text-text-muted">
                {t('h2h.tiles.of', { count: won.record.games })}
              </span>
            </p>
          </>
        )}
      </Half>
      <div className="border-hairline-t border-border pt-3 @[520px]:border-hairline-l @[520px]:border-t-0 @[520px]:pt-0 @[520px]:pl-6">
        <Half
          icon={<IconMoodSad className="size-3.5" aria-hidden="true" />}
          label={t('h2h.tiles.lost')}
        >
          {status !== 'ready' ? (
            waiting
          ) : lost === null ? (
            <p className="text-2sm text-text-muted" data-testid="h2h-tile-no-losses">
              {t('h2h.tiles.noLosses', { name: memberName })}
            </p>
          ) : (
            <>
              <StatsPlayers players={[lost.opponent]} />
              <p className="mt-1.5 text-lg font-semibold tabular-nums" data-testid="h2h-tile-lost">
                {lost.record.losses} {t('h2h.lost')}
                <span className="ml-1 text-2xs font-normal text-text-muted">
                  {t('h2h.tiles.of', { count: lost.record.games })}
                </span>
              </p>
            </>
          )}
        </Half>
      </div>
    </div>
  );
}
