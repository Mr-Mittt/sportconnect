import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Group, GroupInvitation, JoinRequest, SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { GroupDiscoveryPanel } from './GroupDiscoveryPanel';

vi.mock('@/shared/hooks/usePlaceName', () => ({ usePlaceName: () => 'Vietnam - Hanoi' }));

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

function group(overrides: Partial<Group> = {}): Group {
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

function invitation(overrides: Partial<GroupInvitation> = {}): GroupInvitation {
  return {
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
    ...overrides,
  };
}

function joinRequest(overrides: Partial<JoinRequest> = {}): JoinRequest {
  return {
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
    ...overrides,
  };
}

function suggestedGroup(id: number): SuggestedGroup {
  return {
    id,
    sportId: 5,
    groupName: `Suggested ${id}`,
    avatarUrl: null,
    memberCount: 4,
    countryId: 1,
    regionId: 101,
    broadcastContent: null,
  };
}

const baseProps = {
  sportsByKey,
  onOpenGroup: vi.fn(),
  onCreateGroup: vi.fn(),
  onJoinGroup: vi.fn(),
  isLoading: false,
  isError: false,
  onRetry: vi.fn(),
  invitations: [] as GroupInvitation[],
  isInvitationsLoading: false,
  isInvitationsError: false,
  onRetryInvitations: vi.fn(),
  onAcceptInvitation: vi.fn(),
  onRejectInvitation: vi.fn(),
  isAcceptingInvitation: false,
  isRejectingInvitation: false,
  joinRequests: [] as JoinRequest[],
  isJoinRequestsLoading: false,
  isJoinRequestsError: false,
  onRetryJoinRequests: vi.fn(),
  onWithdrawJoinRequest: vi.fn(),
  isWithdrawingJoinRequest: false,
  suggestions: {
    groups: [] as SuggestedGroup[],
    isLoading: false,
    isError: false,
    onRetry: vi.fn(),
    hasMore: false,
    onLoadMore: vi.fn(),
    isLoadingMore: false,
    isLoadMoreError: false,
    requestingGroupName: null as string | null,
    onAskToJoin: vi.fn(),
  },
};

describe('GroupDiscoveryPanel', () => {
  it('shows an empty state when there are no joined groups', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} />);
    expect(screen.getByText("You haven't joined any groups yet.")).toBeInTheDocument();
  });

  it('shows a loading skeleton', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} isLoading />);
    expect(screen.queryByText("You haven't joined any groups yet.")).not.toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} isError onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('renders a card per group, with member count, and opens it on click', async () => {
    const user = userEvent.setup();
    const onOpenGroup = vi.fn();
    render(
      <GroupDiscoveryPanel
        {...baseProps}
        onOpenGroup={onOpenGroup}
        groups={[group({ id: 7, sportId: 5, groupName: 'Downtown Strikers', memberCount: 12 })]}
      />,
    );

    expect(screen.getByText('12 members')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open Downtown Strikers' }));
    expect(onOpenGroup).toHaveBeenCalledWith(7, 5);
  });

  it('Join/Create fire with an empty string when nothing was typed', async () => {
    const user = userEvent.setup();
    const onJoinGroup = vi.fn();
    const onCreateGroup = vi.fn();
    render(
      <GroupDiscoveryPanel {...baseProps} onJoinGroup={onJoinGroup} onCreateGroup={onCreateGroup} groups={[]} />,
    );

    await user.click(screen.getByRole('button', { name: 'Join Group' }));
    await user.click(screen.getByRole('button', { name: 'Create Group' }));
    expect(onJoinGroup).toHaveBeenCalledWith('');
    expect(onCreateGroup).toHaveBeenCalledWith('');
  });

  it('passes the shared input’s trimmed text to whichever button is clicked', async () => {
    const user = userEvent.setup();
    const onJoinGroup = vi.fn();
    const onCreateGroup = vi.fn();
    render(
      <GroupDiscoveryPanel {...baseProps} onJoinGroup={onJoinGroup} onCreateGroup={onCreateGroup} groups={[]} />,
    );

    await user.type(screen.getByLabelText('Group name or invite code'), '  Riverside Ballers  ');
    await user.click(screen.getByRole('button', { name: 'Join Group' }));
    expect(onJoinGroup).toHaveBeenCalledWith('Riverside Ballers');

    await user.click(screen.getByRole('button', { name: 'Create Group' }));
    expect(onCreateGroup).toHaveBeenCalledWith('Riverside Ballers');
  });

  it('hides the Invitations section entirely when there are none (GRP-7)', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} invitations={[]} />);
    expect(screen.queryByRole('region', { name: 'Invitations' })).not.toBeInTheDocument();
  });

  it('shows an invitation row with Accept/Reject, dispatching the invitation id (GRP-7)', async () => {
    const user = userEvent.setup();
    const onAcceptInvitation = vi.fn();
    const onRejectInvitation = vi.fn();
    render(
      <GroupDiscoveryPanel
        {...baseProps}
        groups={[]}
        invitations={[invitation({ id: 3, groupName: 'Riverside Hoopers', inviterFullName: 'Priya Shah' })]}
        onAcceptInvitation={onAcceptInvitation}
        onRejectInvitation={onRejectInvitation}
      />,
    );
    const section = screen.getByRole('region', { name: 'Invitations' });
    expect(within(section).getByText('Riverside Hoopers')).toBeInTheDocument();
    expect(within(section).getByText('Group invitation from Priya Shah')).toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: 'Accept' }));
    expect(onAcceptInvitation).toHaveBeenCalledWith(3);

    await user.click(within(section).getByRole('button', { name: 'Reject' }));
    expect(onRejectInvitation).toHaveBeenCalledWith(3);
  });

  // GRP-8 part 2
  it('merges multiple co-inviters into one row', () => {
    render(
      <GroupDiscoveryPanel
        {...baseProps}
        groups={[]}
        invitations={[invitation({ inviterFullNames: ['Priya Shah', 'Sam Ito', 'Morgan Diaz'] })]}
      />,
    );
    expect(
      screen.getByText('Group invitation from Priya Shah, Sam Ito, and Morgan Diaz'),
    ).toBeInTheDocument();
  });

  // GRP-8 part 3
  it('hides the Join requests section entirely when there are none', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} joinRequests={[]} />);
    expect(screen.queryByRole('region', { name: 'Join requests' })).not.toBeInTheDocument();
  });

  it('shows a join request row with a Withdraw button, dispatching the request id', async () => {
    const user = userEvent.setup();
    const onWithdrawJoinRequest = vi.fn();
    render(
      <GroupDiscoveryPanel
        {...baseProps}
        groups={[]}
        joinRequests={[joinRequest({ id: 9, groupName: 'Weekend Tennis Ladder' })]}
        onWithdrawJoinRequest={onWithdrawJoinRequest}
      />,
    );
    const section = screen.getByRole('region', { name: 'Join requests' });
    expect(within(section).getByText('Weekend Tennis Ladder')).toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: 'Withdraw' }));
    expect(onWithdrawJoinRequest).toHaveBeenCalledWith(9);
  });

  // CLIENT-GROUP-DISCOVERY-1
  it('renders "Groups you may want to join" as the last section, below Join requests', () => {
    const suggestions = { ...baseProps.suggestions, groups: [suggestedGroup(1)] };
    render(
      <GroupDiscoveryPanel {...baseProps} groups={[]} joinRequests={[joinRequest({ id: 9 })]} suggestions={suggestions} />,
    );
    const joinRequests = screen.getByRole('region', { name: 'Join requests' });
    const suggested = screen.getByRole('region', { name: 'Groups you may want to join' });
    expect(joinRequests.compareDocumentPosition(suggested) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(suggested.nextElementSibling).toBeNull();
  });

  it('hides the suggestions section entirely when there are none', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} />);
    expect(screen.queryByRole('region', { name: 'Groups you may want to join' })).not.toBeInTheDocument();
  });

  it('shows suggestions even when the user has joined no group yet (the empty hint stays above them)', () => {
    render(<GroupDiscoveryPanel {...baseProps} groups={[]} suggestions={{ ...baseProps.suggestions, groups: [suggestedGroup(1)] }} />);
    expect(screen.getByText("You haven't joined any groups yet.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask to join Suggested 1' })).toBeInTheDocument();
  });
});
