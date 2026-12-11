import type { GroupMember } from '@/features/feed/types';
import type { GroupFundSettingData } from './useGroupFundSetting';
import type { GroupFundState } from './types';

/** CLIENT-GROUP-FUND-1: builders shared by the fund's tests and stories (not shipped logic). */
export function fundState(overrides: Partial<GroupFundState> = {}): GroupFundState {
  return {
    setUp: true,
    enabled: true,
    treasurerId: 'user-tina',
    treasurerName: 'Tina Tran',
    currency: 'VND',
    openingBalance: 100000,
    balance: 250000,
    ownerOrAdmin: true,
    treasurer: false,
    ...overrides,
  };
}

export function groupMember(userId: string, userFullName: string, roleName: 'group_owner' | 'group_admin' | 'group_member'): GroupMember {
  return {
    id: userId.length,
    groupId: 7,
    userId,
    userFullName,
    userAvatarUrl: null,
    roleId: roleName === 'group_owner' ? 1 : roleName === 'group_admin' ? 2 : 3,
    roleName,
    roleLevel: roleName === 'group_owner' ? 3 : roleName === 'group_admin' ? 2 : 1,
    joinedAt: '2026-01-01T00:00:00Z',
  };
}

/** Owner first in the list on purpose, then an admin, a plain member and the signed-in user (`user-me`), in an order the picker must re-sort. */
export const FUND_TEST_MEMBERS: GroupMember[] = [
  groupMember('user-tina', 'Tina Tran', 'group_member'),
  groupMember('user-admin', 'Adam Admin', 'group_admin'),
  groupMember('user-owner', 'Olivia Owner', 'group_owner'),
  groupMember('user-me', 'Me Myself', 'group_member'),
];

export function fundSettingData(overrides: Partial<GroupFundSettingData> = {}): GroupFundSettingData {
  return {
    fund: fundState(),
    isLoading: false,
    isError: false,
    onRetry: () => undefined,
    members: FUND_TEST_MEMBERS,
    isMembersLoading: false,
    isMembersError: false,
    onRetryMembers: () => undefined,
    onEnableFirstTime: () => undefined,
    onSetEnabled: () => undefined,
    onChangeTreasurer: () => undefined,
    isSaving: false,
    switchFailed: false,
    isChangingTreasurer: false,
    changeFailed: false,
    resetChange: () => undefined,
    ...overrides,
  };
}
