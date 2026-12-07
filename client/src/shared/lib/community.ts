/** A community: a country, or a country and one of its regions (reference ids). A region always has its country. */
export interface CommunityValue {
  countryId: number | null;
  regionId: number | null;
}

/** No community: no country and no region. */
export const NO_COMMUNITY: CommunityValue = { countryId: null, regionId: null };
