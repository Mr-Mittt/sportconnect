import type { GroupMember } from '@/features/feed/types';
import type { GroupFundSettingData } from './useGroupFundSetting';
import type { FundHistoryEntry, FundTask, GroupFundState } from './types';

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
    paymentInfo: null,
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

/** CLIENT-GROUP-FUND-2: a task as the server sends it; the caller's `actions` are set per test. */
export function fundTask(overrides: Partial<FundTask> = {}): FundTask {
  return {
    id: 1,
    kind: 'IN',
    status: 'OPEN',
    amount: 100000,
    message: 'Monthly fee',
    deadline: '2026-12-31T16:59:59.999Z',
    authorId: 'user-tina',
    authorName: 'Tina Tran',
    assigneeId: 'user-me',
    assigneeName: 'Me Myself',
    authorAction: null,
    authorComment: null,
    assigneeAction: null,
    assigneeComment: null,
    direct: false,
    verifiedAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    actions: [],
    ...overrides,
  };
}

export function historyEntry(overrides: Partial<FundHistoryEntry> = {}): FundHistoryEntry {
  return {
    id: 1,
    kind: 'IN',
    amount: 100000,
    message: 'Monthly fee',
    authorId: 'user-tina',
    authorName: 'Tina Tran',
    assigneeId: 'user-me',
    assigneeName: 'Me Myself',
    direct: false,
    counted: true,
    verifiedAt: '2026-12-10T05:00:00Z',
    ...overrides,
  };
}
