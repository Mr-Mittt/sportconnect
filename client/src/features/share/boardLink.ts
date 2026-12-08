import type { BoardPlace } from '@/features/leaderboard/components/WiderBoardsModal';

const DIGITS = /^[0-9]+$/;

function id(raw: string | null | undefined): number | null {
  return raw !== null && raw !== undefined && DIGITS.test(raw) ? Number(raw) : null;
}

/**
 * CLIENT-SHARE-1: reads a board link (`/leaderboards/regions/:regionId` or `/countries/:countryId`, with `?sportId=` and an
 * optional `?countryId=`). `null` when the place or the sport is missing or not a number. A region link with no
 * `countryId` still gets its board (the board read needs only the region id); the place name just stays empty.
 */
export function parseBoardLink(
  scope: 'regions' | 'countries',
  rawPlaceId: string | undefined,
  search: URLSearchParams,
): { sportId: number; place: BoardPlace } | null {
  const placeId = id(rawPlaceId);
  const sportId = id(search.get('sportId'));
  if (placeId === null || sportId === null) return null;
  if (scope === 'countries') return { sportId, place: { countryId: placeId, regionId: null } };
  return { sportId, place: { countryId: id(search.get('countryId')) ?? 0, regionId: placeId } };
}
