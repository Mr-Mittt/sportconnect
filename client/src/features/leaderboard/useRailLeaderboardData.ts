import { useAuthStore } from '@/app/authStore';
import { useMyProfile } from '@/features/profile/useMyProfile';
import type { LeaderboardEntry, LeaderboardScope } from '@/shared/types/leaderboard';
import { railBoardScope } from './railBoard';
import { useBoardKind } from './useBoardKind';
import { useLeaderboard } from './useLeaderboard';

/** How many rows the right-rail card shows before my own pinned row (owner, 2026-11-29). */
export const RAIL_ROWS = 10;

export type RailStatus = 'loading' | 'error' | 'noSport' | 'noPlace' | 'empty' | 'filled';

const entryKey = (entry: LeaderboardEntry) => entry.players.map((player) => player.id).join('+');

interface RailLeaderboardInput {
  /** The group the page is inside, else `undefined`. */
  groupId?: number;
  /** The page's sport (`undefined`: the caller holds none). */
  sportId?: number;
}

/**
 * CLIENT-SESSION-71: the data of the right-rail leaderboard card. Picks the board with `railBoardScope` (the group's, else my region's, else my
 * country's, for the page's sport) and its kind, Single or Pairs, with `useBoardKind` (the sport's `record.leaderboard`), reads its first page through the same `useLeaderboard` query the full board uses (one cache, one request),
 * and keeps the first {@link RAIL_ROWS} entries. **`me` is the caller's own entry when it is not among those rows** (further down the first page or
 * beyond it): the card pins it under a divider. `status` says what to draw: nothing to read yet (`loading`), a failed read (`error`), no sport
 * or no place to look a board up for, a board never built or with no entry (`empty`), or the rows (`filled`).
 */
export function useRailLeaderboardData({ groupId, sportId }: RailLeaderboardInput) {
  const profile = useMyProfile();
  const meId = useAuthStore((state) => state.user?.id);
  const place = {
    countryId: profile.data?.countryId ?? null,
    regionId: profile.data?.regionId ?? null,
  };
  const scope: LeaderboardScope | null = railBoardScope({
    groupId: groupId ?? null,
    sportId: sportId ?? null,
    ...place,
  });
  // the sport's own choice of board (`record.leaderboard`, fallback Single); the card waits for the schema
  const { kind, isReady } = useBoardKind(sportId);
  const board = useLeaderboard(scope ?? undefined, kind, isReady);

  const rows = board.entries.slice(0, RAIL_ROWS);
  const mine = (entry: LeaderboardEntry) =>
    meId !== undefined &&
    entry.players.some((player) => player.id.toLowerCase() === meId.toLowerCase());
  const me = board.board?.me ?? null;
  const pinned = me !== null && !rows.some((row) => entryKey(row) === entryKey(me)) ? me : null;

  let status: RailStatus;
  if (groupId === undefined && sportId === undefined) status = 'noSport';
  else if (scope === null) status = profile.isLoading ? 'loading' : 'noPlace';
  else if (!isReady || board.isLoading) status = 'loading';
  else if (board.isError || board.board === undefined) status = 'error';
  else if (board.board.rankedAt === null || rows.length === 0) status = 'empty';
  else status = 'filled';

  return {
    status,
    scope,
    place,
    rows,
    pinned,
    isMine: mine,
    error: board.error,
    retry: () => void board.refetch(),
  };
}
