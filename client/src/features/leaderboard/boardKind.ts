import { hasPairBoard } from '@/features/groups/sessionConfig/useSportHasPairBoard';
import type { LeaderboardKind } from '@/shared/types/leaderboard';

/**
 * CLIENT-SESSION-71 (owner, 2026-12-03): **which leaderboard a sport shows** is the sport's own choice, `record.leaderboard` in its result schema
 * (next to `record.scoreboard` and `record.ranking`): `"SINGLE"` or `"PARTNER"`. It decides the board the right-rail card shows and the pill every
 * board opens on (the group's, the wider boards, the season's); the pills still let a user switch.
 *
 * **The fallback is `SINGLE`**: the key is absent, its value is not one this client knows, or it says `PARTNER` for a sport that has no pair board
 * (its `record.scoreboard.groupBy` does not name `PARTNER`, so there is nothing to show), or there is no schema at all (a sport that records no
 * results, a schema that did not load). The server stores the key as the admin wrote it and does not read it.
 */
export function leaderboardKindOf(
  document: Record<string, unknown> | null | undefined,
): LeaderboardKind {
  const record = document?.record;
  if (typeof record !== 'object' || record === null) return 'SINGLE';
  const wanted = (record as Record<string, unknown>).leaderboard;
  return wanted === 'PARTNER' && hasPairBoard(document) ? 'PARTNER' : 'SINGLE';
}
