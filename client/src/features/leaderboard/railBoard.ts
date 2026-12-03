import type { LeaderboardScope } from '@/shared/types/leaderboard';

interface RailBoardInput {
  /** The group the page is inside (the Groups page with a group selected), else `null`. */
  groupId: number | null;
  /** The page's sport (the active pill, or the caller's first held sport on a page with none), `null` when the caller holds none. */
  sportId: number | null;
  /** The caller's own place, from their profile. */
  countryId: number | null;
  regionId: number | null;
}

/**
 * CLIENT-SESSION-71 (owner, 2026-11-29): which board the right-rail card shows. **The group's board when the page is inside a group**, otherwise
 * the sport's board for **my region**, falling back to **my country** when I have no region. `null` when there is nothing to read: no sport,
 * or no country (a region without a country cannot happen, the country is the parent).
 */
export function railBoardScope({
  groupId,
  sportId,
  countryId,
  regionId,
}: RailBoardInput): LeaderboardScope | null {
  if (groupId !== null) return { type: 'group', groupId };
  if (sportId === null) return null;
  if (regionId !== null) return { type: 'region', regionId, sportId };
  if (countryId !== null) return { type: 'country', countryId, sportId };
  return null;
}
