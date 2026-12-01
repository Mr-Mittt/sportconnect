import { useTranslation } from 'react-i18next';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import type { StatsScope } from '@/shared/types/statistics';

interface PlacesCardProps {
  scopes: StatsScope[];
  /** "View board" on a row: opens that place's leaderboard (CLIENT-SESSION-42). */
  onOpenBoard: (scope: StatsScope) => void;
}

/**
 * CLIENT-SESSION-41: "Ranking games by place": the regions and countries where the player's ranking games were played, most games
 * first (the server's order). The answer carries ids only; the names come from `/api/reference` in the app's language (the country
 * through `Intl.DisplayNames` on its ISO code, the region as its English name or, in Vietnamese, its native name). Each row has a
 * "View board" button that opens the place's leaderboard (CLIENT-SESSION-42).
 */
export function PlacesCard({ scopes, onOpenBoard }: PlacesCardProps) {
  const { t } = useTranslation('statistics');
  if (scopes.length === 0) return null;
  return (
    <section
      className="border-hairline rounded-xl border-border bg-surface-2 p-3.5"
      aria-label={t('places.title')}
    >
      <h3 className="mb-2 text-sm font-semibold text-text-primary">{t('places.title')}</h3>
      <ul>
        {scopes.map((scope) => (
          <PlaceRow
            key={`${scope.scope}-${scope.countryId}-${scope.regionId ?? 'x'}`}
            scope={scope}
            onOpenBoard={onOpenBoard}
          />
        ))}
      </ul>
    </section>
  );
}

function PlaceRow({
  scope,
  onOpenBoard,
}: {
  scope: StatsScope;
  onOpenBoard: (scope: StatsScope) => void;
}) {
  const { t } = useTranslation('statistics');
  const label = usePlaceName(scope.countryId, scope.regionId);
  const games = scope.values.games ?? null;
  return (
    <li className="border-hairline-t flex items-center justify-between gap-3 border-border py-2 text-2sm first:border-t-0">
      <span className="min-w-0 truncate" data-testid="place-name">
        {label}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {games !== null && (
          <span className="tabular-nums">{t('places.games', { count: games })}</span>
        )}
        <button
          type="button"
          onClick={() => onOpenBoard(scope)}
          aria-label={t('wide.openAria', { place: label })}
          className="cursor-pointer text-2xs text-text-accent underline focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
        >
          {t('places.board')}
        </button>
      </span>
    </li>
  );
}
