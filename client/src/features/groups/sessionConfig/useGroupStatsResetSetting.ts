import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { dateInZone } from '@/shared/lib/zonedDate';
import type { GroupStatsReset } from '@/shared/types/statsReset';
import { useGroupSessionSettings, useUpdateGroupStatsReset } from './hooks';

/** What the group settings' leaderboard-reset row reads and does (CLIENT-SESSION-82). */
export interface GroupStatsResetSettingData {
  /**
   * The group's reset as the settings answer carries it. `null` when the group's sport has statistics off (nothing is shown);
   * `undefined` while the settings load or failed to load, or from a server older than SESSION-105 (nothing is shown).
   */
  reset: GroupStatsReset | null | undefined;
  /** The first day a reset may name (the day the group was created) and the last (today), both in the group's own timezone (`YYYY-MM-DD`). */
  minDate: string;
  maxDate: string;
  /** Sets the date, or clears the reset with `null`. The recount runs in the background; the answer is `PENDING`. */
  onSet: (resetDate: string | null) => void;
  /** Reads the settings again (the recount's state), for the Refresh button. */
  onRefresh: () => void;
  isSaving: boolean;
  isError: boolean;
  /** The localized line for a coded failure (`errors:codes`); the section falls back to its own static line. */
  errorText?: string;
}

interface StatsResetGroup {
  id: number;
  createdAt: string;
  timezone: string | null;
}

/**
 * CLIENT-SESSION-82: the data boundary of the group settings' leaderboard-reset row. It reads the same settings query as the other sections
 * (`GET .../settings`, one request, `statsReset`) and has **its own update instance**, so a failed save here never shows in another section.
 * Date limits are computed in the group's timezone (`Group.timezone`, UTC when the group has none).
 */
export function useGroupStatsResetSetting(group: StatsResetGroup | undefined, enabled: boolean): GroupStatsResetSettingData {
  const settingsQuery = useGroupSessionSettings(group?.id, enabled);
  const update = useUpdateGroupStatsReset();
  const timeZone = group?.timezone ?? null;

  return {
    reset: settingsQuery.data?.statsReset,
    minDate: group === undefined ? '' : dateInZone(group.createdAt, timeZone),
    maxDate: dateInZone(new Date(), timeZone),
    onSet: (resetDate) => {
      if (group === undefined) return;
      update.mutate({ groupId: group.id, payload: { resetDate } });
    },
    onRefresh: () => void settingsQuery.refetch(),
    isSaving: update.isPending,
    isError: update.isError,
    errorText: update.isError ? getCodedErrorMessage(update.error) : undefined,
  };
}
