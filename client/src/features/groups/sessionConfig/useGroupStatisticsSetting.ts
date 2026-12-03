import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { useGroupSessionSettings, useUpdateGroupSessionSettings } from './hooks';

/** What the group settings' "Statistics and leaderboard" section reads and does (CLIENT-SESSION-60). */
export interface GroupStatisticsSettingData {
  /**
   * The group's switch. `null` when the group's sport has statistics off (or the group has no sport): the section is not shown then.
   * `undefined` while the settings load or when they failed to load (the Sessions section shows that failure): not shown either.
   */
  statisticsEnabled: boolean | null | undefined;
  /** Saves the switch at once; the settings cache takes the answer, and the group feed refreshes (the server writes a post). */
  onSet: (next: boolean) => void;
  isSaving: boolean;
  isError: boolean;
  /** The localized line for a coded failure (`errors:codes`); the section falls back to its own static line. */
  errorText?: string;
}

/**
 * CLIENT-SESSION-60: the data boundary of the group's statistics and leaderboard switch. It reads the same settings query as the Sessions
 * section (`GET /api/sessions/group/{groupId}/settings`, one request) and has **its own update instance**, so a failed save here never
 * shows in the Sessions section. The `PUT` body is `{ statisticsEnabled }` only: the server changes nothing else for it.
 */
export function useGroupStatisticsSetting(groupId: number | undefined, enabled: boolean): GroupStatisticsSettingData {
  const settingsQuery = useGroupSessionSettings(groupId, enabled);
  const update = useUpdateGroupSessionSettings();

  return {
    statisticsEnabled: settingsQuery.data?.statisticsEnabled,
    onSet: (next) => {
      if (groupId === undefined) return;
      update.mutate({ groupId, payload: { statisticsEnabled: next } });
    },
    isSaving: update.isPending,
    isError: update.isError,
    errorText: update.isError ? getCodedErrorMessage(update.error) : undefined,
  };
}
