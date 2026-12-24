/** 1:1 with `SportRegionCountResponse` (`modules/sport/sport-api`, A26): `GET /api/sports/profiles/region-count`. */
export interface SportRegionCountResponse {
  sportId: number;
  regionId: number;
  /** Every sport-profile row of the sport in the region, deactivated profiles and accounts included. */
  count: number;
}
