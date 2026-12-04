import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Group, GroupInvitation, JoinRequest } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { GroupDiscoveryPanel } from './GroupDiscoveryPanel';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

function group(overrides: Partial<Group>): Group {
  return {
    id: 1,
    sportId: 5,
    groupName: 'Riverside Ballers',
    description: null,
    avatarUrl: null,
    coverUrl: null,
    isPrivate: false,
    isActive: true,
    createdBy: 'user-1',
    createdByFullName: 'Jordan Lee',
    memberCount: 42,
    currentUserRole: 'group_member',
    createdAt: '2026-07-15T00:00:00Z',
    updatedAt: '2026-07-15T00:00:00Z',
    pinnedPosts: null,
    countryId: 1,
    regionId: 101,
    timezone: null,
    ...overrides,
  };
}

// GRP-7/GRP-8
const invitation: GroupInvitation = {
  id: 1,
  groupId: 2,
  groupName: 'Riverside Hoopers',
  sportId: 6,
  inviterId: 'user-4',
  inviterFullName: 'Priya Shah',
  inviterFullNames: ['Priya Shah'],
  inviteeId: 'user-1',
  inviteeFullName: 'Jordan Lee',
  status: 'pending_user',
  reviewedBy: 'user-5',
  reviewedAt: '2026-07-16T00:00:00Z',
  createdAt: '2026-07-16T00:00:00Z',
  updatedAt: '2026-07-16T00:00:00Z',
};

// GRP-8 part 2: a merged invitation from more than one co-inviter.
const mergedInvitation: GroupInvitation = {
  ...invitation,
  id: 6,
  inviterFullNames: ['Priya Shah', 'Sam Ito', 'Morgan Diaz'],
};

// GRP-8 part 3
const joinRequest: JoinRequest = {
  id: 1,
  groupId: 3,
  groupName: 'Weekend Tennis Ladder',
  userId: 'user-1',
  userFullName: 'Jordan Lee',
  userAvatarUrl: null,
  status: 'pending',
  message: null,
  reviewedBy: null,
  reviewedByFullName: null,
  reviewedAt: null,
  createdAt: '2026-07-17T00:00:00Z',
  updatedAt: '2026-07-17T00:00:00Z',
};

const meta = {
  title: 'Groups/GroupDiscoveryPanel',
  component: GroupDiscoveryPanel,
  args: {
    groups: [],
    sportsByKey,
    onOpenGroup: () => {},
    onCreateGroup: () => {},
    onJoinGroup: () => {},
    isLoading: false,
    isError: false,
    onRetry: () => {},
    invitations: [],
    isInvitationsLoading: false,
    isInvitationsError: false,
    onRetryInvitations: () => {},
    onAcceptInvitation: () => {},
    onRejectInvitation: () => {},
    isAcceptingInvitation: false,
    isRejectingInvitation: false,
    joinRequests: [],
    isJoinRequestsLoading: false,
    isJoinRequestsError: false,
    onRetryJoinRequests: () => {},
    onWithdrawJoinRequest: () => {},
    isWithdrawingJoinRequest: false,
    suggestions: {
    groups: [],
    isLoading: false,
    isError: false,
    onRetry: () => {},
    hasMore: false,
    onLoadMore: () => {},
    isLoadingMore: false,
    isLoadMoreError: false,
    requestingGroupName: null,
    onAskToJoin: () => {},
  },
  },
} satisfies Meta<typeof GroupDiscoveryPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ZeroGroups: Story = {};

/** GRP-7: the Invitations section above the (empty) joined-groups grid. */
export const WithInvitation: Story = {
  args: { invitations: [invitation] },
};

/** GRP-8 part 2: multiple co-inviters render as one merged row. */
export const WithMergedInvitation: Story = {
  args: { invitations: [mergedInvitation] },
};

/** GRP-8 part 3: the new Join requests section, below the joined-groups grid. */
export const WithJoinRequest: Story = {
  args: { joinRequests: [joinRequest] },
};

export const WithGroups: Story = {
  args: {
    groups: [
      group({ id: 1, sportId: 5, groupName: 'Riverside Ballers', memberCount: 42 }),
      group({ id: 2, sportId: 5, groupName: 'Downtown Strikers', memberCount: 12 }),
    ],
  },
};

// Self-contained placeholder photo (no network dependency).
const placeholderCoverUrl =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='160'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23085041'/%3E%3Cstop offset='100%25' stop-color='%231f8f6f'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='400' height='160' fill='url(%23g)'/%3E%3C/svg%3E";

/** One group has a real cover photo, the other falls back to initials. */
export const WithCoverPhoto: Story = {
  args: {
    groups: [
      group({ id: 1, sportId: 5, groupName: 'Riverside Ballers', memberCount: 42, coverUrl: placeholderCoverUrl }),
      group({ id: 2, sportId: 5, groupName: 'Downtown Strikers', memberCount: 12 }),
    ],
  },
};

export const Loading: Story = { args: { isLoading: true } };
export const ErrorState: Story = { args: { isError: true } };
