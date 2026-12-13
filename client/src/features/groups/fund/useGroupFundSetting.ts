import type { GroupMember } from '@/features/feed/types';
import { useGroupMembers } from '@/features/feed/hooks/useGroupMembers';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { useChangeFundTreasurer, useGroupFund, useUpdateGroupFund } from './hooks';
import type { GroupFundState } from './types';

/** What the group settings' "Group fund" section reads and does (CLIENT-GROUP-FUND-1). */
export interface GroupFundSettingData {
  /** `undefined` while the state loads or when it failed to load. */
  fund: GroupFundState | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** The members the Treasurer picker lists (the Members tab's one page of 100); empty until loaded. */
  members: GroupMember[];
  isMembersLoading: boolean;
  isMembersError: boolean;
  onRetryMembers: () => void;
  /** The first enable: the Treasurer is required, the opening balance (VND, 0 to 10^12) is optional. `onSuccess` runs when the server accepted it. */
  onEnableFirstTime: (treasurerId: string, openingBalance?: number) => void;
  /** Every later switch. A switch back on keeps the Treasurer and the balance. */
  onSetEnabled: (enabled: boolean, onSuccess?: () => void) => void;
  onChangeTreasurer: (treasurerId: string, onSuccess?: () => void) => void;
  isSaving: boolean;
  /** The localized line for a coded failure of the switch (`errors:codes`); the section falls back to its own static line. */
  switchErrorText?: string;
  switchFailed: boolean;
  isChangingTreasurer: boolean;
  changeFailed: boolean;
  changeErrorText?: string;
  /** Forgets the last failed Treasurer change (the dialog opens clean each time). */
  resetChange: () => void;
}

/**
 * CLIENT-GROUP-FUND-1: the data boundary of the group settings' "Group fund" section. The state is the same query the Groups page reads to
 * decide whether the Fund tab shows (one request per group), the members are the Members tab's query, and the switch and the Treasurer change
 * each have **their own mutation instance**, so a failed Treasurer change never shows under the switch. Both writes put the answer (the new
 * state) into the cache, so the tab, the section and the tab's visibility all follow at once.
 */
export function useGroupFundSetting(
  groupId: number | undefined,
  /** Read the state: true while a group is open, because the state decides whether the Fund tab shows. */
  enabled: boolean,
  /** Read the members for the Treasurer picker: only while the Settings tab is open. */
  membersEnabled: boolean,
): GroupFundSettingData {
  const fundQuery = useGroupFund(groupId, enabled);
  const membersQuery = useGroupMembers(groupId, membersEnabled);
  const update = useUpdateGroupFund();
  const change = useChangeFundTreasurer();

  return {
    fund: fundQuery.data,
    isLoading: fundQuery.isLoading,
    isError: fundQuery.isError,
    onRetry: () => void fundQuery.refetch(),
    members: membersQuery.data?.content ?? [],
    isMembersLoading: membersQuery.isLoading,
    isMembersError: membersQuery.isError,
    onRetryMembers: () => void membersQuery.refetch(),
    onEnableFirstTime: (treasurerId, openingBalance) => {
      if (groupId === undefined) return;
      update.mutate({
        groupId,
        payload: openingBalance === undefined ? { enabled: true, treasurerId } : { enabled: true, treasurerId, openingBalance },
      });
    },
    onSetEnabled: (next, onSuccess) => {
      if (groupId === undefined) return;
      update.mutate({ groupId, payload: { enabled: next } }, { onSuccess });
    },
    onChangeTreasurer: (treasurerId, onSuccess) => {
      if (groupId === undefined) return;
      change.mutate({ groupId, payload: { treasurerId } }, { onSuccess });
    },
    isSaving: update.isPending,
    switchFailed: update.isError,
    switchErrorText: update.isError ? getCodedErrorMessage(update.error) : undefined,
    isChangingTreasurer: change.isPending,
    changeFailed: change.isError,
    changeErrorText: change.isError ? getCodedErrorMessage(change.error) : undefined,
    resetChange: () => change.reset(),
  };
}
