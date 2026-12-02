import type { SessionStatus } from '@/shared/types/session';
import type { FittingSeason } from './types';

/** Why a group owner or admin cannot add this session to a season: nothing to add it to, or the session itself cannot be added. */
export type SeasonAreaDisabledReason = 'NO_SEASON' | 'DRAFT' | 'CANCELLED';

/**
 * CLIENT-SESSION-67 (`design-reference-season.html`, "Session footer"): what the season area of a group session's detail shows.
 * - `manager` (an owner or admin): a button, **Remove from season** when the session is in the season, **Re-add to season** when an AUTO season took it out,
 *   **Add to season** when a MANUAL season does not have it; the season's name is the hint beside it.
 * - `managerDisabled`: a disabled **Add to season** with a tip saying why (no season runs on the session's time, a draft, a cancelled session).
 * - `member`: a hint only, the season when the session is in it (linked, or will be linked), else none. The hint is two lines: the season's name, then its dates.
 */
export type SeasonAreaState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'manager'; action: 'ADD' | 'READD' | 'REMOVE'; season: FittingSeason }
  | { kind: 'managerDisabled'; reason: SeasonAreaDisabledReason }
  | { kind: 'member'; season: FittingSeason | null };

interface SeasonAreaInput {
  isManager: boolean;
  sessionStatus: SessionStatus;
  /** The fitting read: `undefined` until it answers. */
  fitting: readonly FittingSeason[] | undefined;
  isLoading: boolean;
  isError: boolean;
}

/** The statuses the server answers nothing for: a cancelled session and a draft cannot be in a season (SESSION-91), so the fitting read is not even asked. */
export const isSeasonlessStatus = (status: SessionStatus) =>
  status === 'CANCELLED' || status === 'PREPARING';

/** Decides what the season area shows. Pure: the container reads the data, the view draws the answer. */
export function seasonAreaState(input: SeasonAreaInput): SeasonAreaState {
  const { isManager, sessionStatus, fitting, isLoading, isError } = input;
  if (isSeasonlessStatus(sessionStatus)) {
    return isManager
      ? { kind: 'managerDisabled', reason: sessionStatus === 'CANCELLED' ? 'CANCELLED' : 'DRAFT' }
      : { kind: 'member', season: null };
  }
  if (isError) return { kind: 'error' };
  if (isLoading || fitting === undefined) return { kind: 'loading' };
  const season = fitting[0];
  if (season === undefined) {
    return isManager
      ? { kind: 'managerDisabled', reason: 'NO_SEASON' }
      : { kind: 'member', season: null };
  }
  if (!isManager) return { kind: 'member', season: season.inSeason ? season : null };
  if (season.inSeason) return { kind: 'manager', action: 'REMOVE', season };
  return {
    kind: 'manager',
    action: season.collectionMode === 'AUTO' ? 'READD' : 'ADD',
    season,
  };
}

/**
 * What the session detail modal gets for its season area (from `useSessionSeasonAreaData`, through `useSessionDetailModalData`): what to show, the button's
 * handler, whether a change is being saved, a failed change's line, and the Remove confirmation (open while `removing` is a season).
 */
export interface SessionSeasonAreaData {
  state: SeasonAreaState;
  isPending: boolean;
  errorText?: string;
  onAction: (action: 'ADD' | 'READD' | 'REMOVE', season: FittingSeason) => void;
  removing: FittingSeason | null;
  onConfirmRemove: () => void;
  onCancelRemove: () => void;
}
