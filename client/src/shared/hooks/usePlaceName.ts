import { useMemo } from 'react';
import { useLocaleStore } from '@/app/localeStore';
import { useCountries } from '@/shared/hooks/useCountries';
import { useRegions } from '@/shared/hooks/useRegions';

/**
 * CLIENT-SESSION-41/42: "Vietnam, Hanoi" for a country id and an optional region id. The statistics answers carry ids only; the names come
 * from `/api/reference` in the app's language (the country through `Intl.DisplayNames` on its ISO code, the region as its English name or,
 * in Vietnamese, its native name). An id the reference data does not know leaves its part out (the empty string while loading).
 * `separator` joins the two parts (default ", "; the suggested-group card shows "Vietnam - Hanoi").
 */
export function usePlaceName(countryId: number | null, regionId: number | null, separator = ', '): string {
  const locale = useLocaleStore((state) => state.locale);
  const countries = useCountries();
  const regions = useRegions(regionId !== null ? countryId : null);
  return useMemo(() => {
    const country = countries.data.find((candidate) => candidate.id === countryId);
    const countryName = country
      ? (new Intl.DisplayNames([locale], { type: 'region' }).of(country.iso2) ?? country.name)
      : undefined;
    const region =
      regionId === null ? undefined : regions.data.find((candidate) => candidate.id === regionId);
    const regionName = region ? (locale === 'vi' ? region.nativeName : region.name) : undefined;
    return [countryName, regionName]
      .filter((part): part is string => part !== undefined)
      .join(separator);
  }, [countries.data, regions.data, countryId, regionId, locale, separator]);
}
