import { IconEqual, IconMedal, IconTrophy, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { UserName } from '@/shared/components/UserName';
import { formatShortDate } from '@/shared/lib/statsFormat';
import { cn } from '@/shared/lib/utils';
import type { StatsGame, StatsOutcome } from '@/shared/types/statistics';
import { LoadMoreButton } from '@/shared/components/stats/LoadMoreButton';

const OUTCOME_STYLE: Record<StatsOutcome, { icon: typeof IconTrophy; className: string }> = {
  WIN: { icon: IconTrophy, className: 'bg-bg-success' },
  LOSS: { icon: IconX, className: 'bg-bg-danger' },
  DRAW: { icon: IconEqual, className: 'bg-surface-1' },
};

interface GamesHistoryProps {
  games: StatsGame[];
  isLoading: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  /** The signed-in player: their name is highlighted in every team. */
  currentUserId?: string;
}

/**
 * CLIENT-SESSION-41: "My games", the player's counted games newest first. Each game has its outcome for the player (an icon and a word, so
 * the colour is never the only signal), the title and date, the Ranking badge when it counted as a ranking game, and the two teams with
 * their scores. The outcome is absent when the sport's schema can no longer read the record. Load more follows the server's cursor.
 */
export function GamesHistory({
  games,
  isLoading,
  isError,
  hasNextPage,
  isFetchingNextPage,
  isPageError,
  onLoadMore,
  onRetry,
  currentUserId,
}: GamesHistoryProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  return (
    <section
      className="border-hairline rounded-xl border-border bg-surface-2 p-3.5"
      aria-label={t('history.title')}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{t('history.title')}</h3>
        <span className="text-2xs text-text-muted">{t('history.newest')}</span>
      </div>
      {isLoading ? (
        <p className="py-4 text-center text-2sm text-text-muted">{t('loading')}</p>
      ) : isError ? (
        <div className="py-4 text-center">
          <p role="alert" className="text-2sm text-text-danger">
            {t('history.error')}
          </p>
          <button
            type="button"
            className="mt-1 text-2sm text-text-accent underline"
            onClick={onRetry}
          >
            {t('retry')}
          </button>
        </div>
      ) : games.length === 0 ? (
        <EmptyHint className="py-4">{t('history.empty')}</EmptyHint>
      ) : (
        <ul>
          {games.map((game) => {
            const outcome = game.outcome === null ? null : OUTCOME_STYLE[game.outcome];
            return (
              <li
                key={game.recordId}
                className="border-hairline-t grid gap-1 border-border py-2.5 first:border-t-0 first:pt-0"
                data-testid="stats-game"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {outcome !== null && game.outcome !== null && (
                    <span
                      data-outcome={game.outcome}
                      className={cn(
                        'border-hairline inline-flex items-center gap-1 rounded-full border-border-strong px-2 py-0.5 text-2xs font-semibold text-text-primary',
                        outcome.className,
                      )}
                    >
                      <outcome.icon className="size-[11px]" aria-hidden="true" />
                      {t(`outcome.${game.outcome}`)}
                    </span>
                  )}
                  <span className="text-2sm font-medium text-text-primary">
                    {game.title ?? t('history.untitled')}
                  </span>
                  {game.ranking && (
                    <span
                      data-testid="ranking-badge"
                      className="inline-flex items-center gap-1 rounded-full bg-bg-accent px-2 py-0.5 text-2xs text-text-accent"
                    >
                      <IconMedal className="size-[11px]" aria-hidden="true" />
                      {t('ranking')}
                    </span>
                  )}
                  <span className="ml-auto text-2xs text-text-muted">
                    {formatShortDate(game.playedAt, locale)}
                  </span>
                </div>
                {/* "players score vs score players", centred, the way the Result section reads a game; the signed-in player is highlighted. */}
                <p
                  className="text-center text-2xs text-text-secondary"
                  data-testid="stats-game-teams"
                >
                  <TeamNames
                    team={game.teams[0]}
                    currentUserId={currentUserId}
                    scoreFirst={false}
                  />{' '}
                  <span className="text-2xs text-text-muted">{t('history.vs')}</span>{' '}
                  <TeamNames team={game.teams[1]} currentUserId={currentUserId} scoreFirst />
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <LoadMoreButton
        hasNextPage={hasNextPage}
        isFetching={isFetchingNextPage}
        isError={isPageError}
        onLoadMore={onLoadMore}
      />
    </section>
  );
}

/** One team of a game: its players' names then its score, or (`scoreFirst`, the right-hand team) the score then the names. */
function TeamNames({
  team,
  currentUserId,
  scoreFirst,
}: {
  team: StatsGame['teams'][number];
  currentUserId: string | undefined;
  scoreFirst: boolean;
}) {
  const { t } = useTranslation('statistics');
  const names = team.players.map((player, index) => (
    <span key={player.id}>
      {index > 0 && ', '}
      <span
        data-me={player.id === currentUserId || undefined}
        className={player.id === currentUserId ? 'font-semibold text-text-accent' : undefined}
      >
        <UserName
          userId={player.fullName === null ? null : player.id}
          name={player.fullName ?? t('groups.formerPlayer')}
        />
      </span>
    </span>
  ));
  const score = (
    <b className="font-semibold text-text-primary" data-testid="stats-game-score">
      {team.scores.map((value) => value ?? '–').join(' ')}
    </b>
  );
  return (
    <span>
      {scoreFirst && <>{score} </>}
      {names}
      {!scoreFirst && <> {score}</>}
    </span>
  );
}
