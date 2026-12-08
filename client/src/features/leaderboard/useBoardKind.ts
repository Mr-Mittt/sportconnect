import { useState } from 'react';
import { useAuthGate } from '@/shared/auth/useAuthGate';
import { useResultSchema } from '@/shared/hooks/useResultSchema';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { leaderboardKindOf } from './boardKind';

/**
 * CLIENT-SESSION-71: the Single / Pairs kind a board shows. It starts as the sport's own choice (`leaderboardKindOf` of its result schema,
 * `record.leaderboard`, fallback Single) and a user's click on a pill (`setKind`) replaces it for as long as the screen stays. **`isReady` is false
 * while the sport's schema loads**: a board waits for it (pass it as `useLeaderboard`'s `enabled`), so a Pairs sport never flashes the Single
 * board first. A schema that fails to load is ready, as Single. `sportId` `null` or `undefined` (a group with no sport) is ready at once, Single.
 */
export function useBoardKind(sportId: number | null | undefined): {
  kind: LeaderboardKind;
  setKind: (kind: LeaderboardKind) => void;
  isReady: boolean;
} {
  // CLIENT-SHARE-1: the sport's result schema is signed-in only, so a stranger's board opens on Single (both pills stay).
  const gate = useAuthGate();
  const schema = useResultSchema(gate.isAnonymous ? undefined : (sportId ?? undefined));
  const [chosen, setChosen] = useState<LeaderboardKind | null>(null);
  return {
    kind: chosen ?? leaderboardKindOf(schema.data),
    setKind: setChosen,
    isReady: !schema.isLoading,
  };
}
