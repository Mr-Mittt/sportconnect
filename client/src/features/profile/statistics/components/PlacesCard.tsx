import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { useCountries } from '@/shared/hooks/useCountries';
import { useRegions } from '@/shared/hooks/useRegions';
import type { StatsScope } from '@/shared/types/statistics';

interface PlacesCardProps {
  scopes: StatsScope[];
}

/**
 * CLIENT-SESSION-41: "Ranking games by place": the regions and countries where the player's ranking games were played, most games
 * first (the server's order). The answer carries ids only; the names come from `/api/reference` in the app's language (the country
 * through `Intl.DisplayNames` on its ISO code, the region as its English name or, in Vietnamese, its native name). Each row has a
 * "View board" link that is **disabled** until the boards exist (CLIENT-SESSION-42).
 */
export function PlacesCard({ scopes }: PlacesCardProps) {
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
          />
        ))}
      </ul>
    </section>
  );
}

function PlaceRow({ scope }: { scope: StatsScope }) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const countries = useCountries();
  const regions = useRegions(scope.regionId !== null ? scope.countryId : null);
  const label = useMemo(() => {
    const country = countries.data.find((candidate) => candidate.id === scope.countryId);
    const countryName = country
      ? (new Intl.DisplayNames([locale], { type: 'region' }).of(country.iso2) ?? country.name)
      : undefined;
    const region =
      scope.regionId === null
        ? undefined
        : regions.data.find((candidate) => candidate.id === scope.regionId);
    const regionName = region ? (locale === 'vi' ? region.nativeName : region.name) : undefined;
    return [countryName, regionName]
      .filter((part): part is string => part !== undefined)
      .join(', ');
  }, [countries.data, regions.data, scope.countryId, scope.regionId, locale]);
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
          disabled
          title={t('places.boardSoon')}
          className="cursor-not-allowed text-2xs text-text-muted"
        >
          {t('places.board')}
        </button>
      </span>
    </li>
  );
}
