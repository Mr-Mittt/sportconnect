import type { GroupStatsReset, ResetState } from '../../../src/shared/types/statsReset.ts';
import { createSessionStore } from '../sessionStore.ts';

/**
 * CLIENT-SESSION-82 (SESSION-105): the leaderboard reset of each group, per test session, shared by the settings, statistics and leaderboard
 * handlers (they live in three files). A request records the target and the group is `PENDING`: the settings answer says so, and the group's statistics
 * and leaderboard answer `PENDING` with no data like the server mid-recount, until the test finishes the recount through the admin route
 * `finish-stats-reset` (a recount that ends by itself would race the test). A date of `null` is a clear.
 */
interface MockReset {
  appliedDate: string | null;
  targetDate: string | null;
  state: ResetState;
}

const store = createSessionStore(() => new Map<number, MockReset>());

function entry(sessionId: string, groupId: number): MockReset {
  const groups = store.get(sessionId);
  let reset = groups.get(groupId);
  if (reset === undefined) {
    reset = { appliedDate: null, targetDate: null, state: 'READY' };
    groups.set(groupId, reset);
  }
  return reset;
}

/** The `statsReset` of the settings answer (no side effect: reading the settings does not advance the recount). */
export function statsResetOf(sessionId: string, groupId: number): GroupStatsReset {
  const reset = entry(sessionId, groupId);
  return { groupId, resetDate: reset.appliedDate, targetDate: reset.state === 'READY' ? reset.appliedDate : reset.targetDate, resetState: reset.state };
}

/** A new request (`null` clears): the group is `PENDING` until its statistics or leaderboard are read once. */
export function requestStatsReset(sessionId: string, groupId: number, date: string | null): GroupStatsReset {
  const reset = entry(sessionId, groupId);
  reset.targetDate = date;
  reset.state = 'PENDING';
  return statsResetOf(sessionId, groupId);
}

/** The state a read of the group's statistics or leaderboard reports: the same as the settings'. */
export function stateForRead(sessionId: string, groupId: number): ResetState {
  return entry(sessionId, groupId).state;
}

/** Ends every running recount of the session: the targets are applied and the groups are `READY`. */
export function finishStatsReset(sessionId: string): void {
  for (const reset of store.get(sessionId).values()) {
    if (reset.state === 'READY') continue;
    reset.appliedDate = reset.targetDate;
    reset.state = 'READY';
  }
}

export function resetGroupStatsResetState(sessionId: string): void {
  store.reset(sessionId);
}
