import { useCountries } from '@/shared/hooks/useCountries';
import { useRegions } from '@/shared/hooks/useRegions';
import type { CountryResponse, RegionResponse } from '@/shared/types/reference';

/** What the group's Country / Region selects read (CLIENT-GROUP-GEO-1). */
export interface GroupGeoFieldsData {
  countries: CountryResponse[];
  /** The selected country's regions (empty until a country is picked). */
  regions: RegionResponse[];
  /** `GET /reference/countries` failed: both selects render disabled with the shared error line. */
  isReferenceError: boolean;
  /** Only the selected country's regions failed to load. */
  isRegionsError: boolean;
}

/**
 * CLIENT-GROUP-GEO-1: the reference data behind a group's Country and Region selects: the active countries and the regions of the selected one
 * (public reference reads, cached for the session by their hooks). A group has no language, no "use my location" and no resolve call, so this is
 * not `useGeoLocaleFieldsData`.
 */
export function useGroupGeoFieldsData(countryId: number | null): GroupGeoFieldsData {
  const countries = useCountries();
  const regions = useRegions(countryId);
  return {
    countries: countries.data,
    regions: regions.data,
    isReferenceError: countries.isError,
    isRegionsError: regions.isError,
  };
}
