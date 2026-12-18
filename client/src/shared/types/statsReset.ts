/**
 * CLIENT-SESSION-82 (SESSION-105): where a group's leaderboard reset stands. `PENDING` and `FAILED` both mean "the numbers are being recounted":
 * the group's statistics and leaderboard answer with no data meanwhile, and the server retries a failed recount by itself, so the screens treat
 * the two the same.
 */
export type ResetState = 'READY' | 'PENDING' | 'FAILED';

/** `PUT /api/sessions/group/{groupId}/stats-reset` answer and `statsReset` of `GET .../settings` (mirrors `GroupStatsResetResponse`). */
export interface GroupStatsReset {
  groupId: number;
  /** The date the group's numbers count from now (`YYYY-MM-DD`, in the group's timezone); `null` when no reset is applied. */
  resetDate: string | null;
  /** The date being applied while a recount runs; equals `resetDate` when `READY`; `null` when the reset is being cleared. */
  targetDate: string | null;
  resetState: ResetState;
}

/** True while the group's numbers are being recounted: no data is returned for them and the picker is locked. */
export function isRecounting(state: ResetState | null | undefined): boolean {
  return state === 'PENDING' || state === 'FAILED';
}
