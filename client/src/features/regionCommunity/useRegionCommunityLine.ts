import { useMemo } from 'react';
import { useTopBarSportStore } from '@/app/topBarSportStore';
import { useLocaleStore } from '@/app/localeStore';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { useCountries } from '@/shared/hooks/useCountries';
import { useRegions } from '@/shared/hooks/useRegions';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useRegionCommunityCount } from './useRegionCommunityCount';

export interface RegionCommunityLineData {
  countryName: string;
  regionName: string;
  count: number;
  sportKey: string;
}

/**
 * SPORT-20: everything the line under the wordmark needs, or `null` when it must not show: no sport selector on the
 * page, no country or region on the profile, a name or the count still loading, or any of them failed. One hide rule,
 * so the component has no half-states. The country name is localized with `Intl.DisplayNames` by `iso2` and the
 * region name by locale (`nativeName` for `vi`), the same convention as `CommunityPicker`.
 */
export function useRegionCommunityLine(): RegionCommunityLineData | null {
  const activeSportKey = useTopBarSportStore((state) => state.activeSportKey);
  const locale = useLocaleStore((state) => state.locale);
  const profile = useMyProfile();
  const catalog = useSportCatalog();
  const countryId = profile.data?.countryId ?? null;
  const regionId = profile.data?.regionId ?? null;
  const countries = useCountries();
  const regions = useRegions(countryId);

  const sportId = useMemo(
    () => (activeSportKey === null ? null : (catalog.data.find((sport) => sport.key === activeSportKey)?.id ?? null)),
    [activeSportKey, catalog.data],
  );
  const hasRegion = countryId !== null && regionId !== null;
  const count = useRegionCommunityCount(hasRegion ? sportId : null, hasRegion ? regionId : null);

  const country = countries.data.find((candidate) => candidate.id === countryId);
  const region = regions.data.find((candidate) => candidate.id === regionId);
  if (!hasRegion || sportId === null || country === undefined || region === undefined || count.data === undefined) {
    return null;
  }
  return {
    countryName: new Intl.DisplayNames([locale], { type: 'region' }).of(country.iso2) ?? country.name,
    regionName: locale === 'vi' ? region.nativeName : region.name,
    count: count.data,
    sportKey: activeSportKey ?? '',
  };
}
