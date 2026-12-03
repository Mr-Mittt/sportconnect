import { useEffect } from 'react';
import { useSportProfiles } from '@/shared/hooks/useSportProfiles';
import type { SportKey } from '@/shared/types/sport';

/**
 * CLIENT-SESSION-42 (owner, 2026-12-01): the "All" sport pill is gone from every page, so a page's active sport is always one of the caller's
 * sport profiles. The page's store holds `null` until it is resolved (a first visit, or an old session that stored `'all'`, see the
 * stores' `migrate`); this turns `null` into the caller's **first held sport profile** and writes the pick back once so the pill and the
 * store agree. The same shape `useMatchesActiveSport` and `useProfileActiveSport` already had.
 *
 * Returns `undefined` only for a caller with no sport profile at all; each page's own zero-sport gate handles that case.
 */
export function useResolvedActiveSport(
  stored: SportKey | null,
  setStored: (sport: SportKey) => void,
): SportKey | undefined {
  const sportProfiles = useSportProfiles();
  const firstProfileKey = sportProfiles.data[0]?.key;

  useEffect(() => {
    if (stored === null && firstProfileKey !== undefined) setStored(firstProfileKey);
  }, [stored, firstProfileKey, setStored]);

  return stored ?? firstProfileKey;
}
