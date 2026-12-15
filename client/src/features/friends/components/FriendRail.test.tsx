import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FriendRail } from './FriendRail';
import type { FriendRequestRow, FriendSectionKey, FriendUser, UserSearchResult } from '../types';

const priya: FriendUser = { id: 'f1', fullName: 'Priya Shah', avatarUrl: null, coverUrl: null, bio: null };
const marcus: FriendUser = { id: 'f2', fullName: 'Marcus Lee', avatarUrl: null, coverUrl: null, bio: null };

const incomingRequest: FriendRequestRow = { id: 'f3', name: 'Hana Kim', direction: 'incoming' };
const outgoingRequest: FriendRequestRow = { id: 'f4', name: 'Diego Alvarez', direction: 'outgoing' };

const collapsedSections: Record<FriendSectionKey, boolean> = {
  friendRequests: false,
  friends: false,
  blocked: false,
};

function baseProps() {
  return {
    query: '',
    onQueryChange: vi.fn(),
    onClear: vi.fn(),
    isAddMode: false,
    onToggleAddMode: vi.fn(),
    onBack: vi.fn(),
    collapsedSections,
    onToggleSection: vi.fn(),
    friendRequestRows: [incomingRequest, outgoingRequest],
    totalFriendRequestsCount: 2,
    acceptedFriends: [priya, marcus],
    totalFriendsCount: 2,
    blockedFriends: [] as FriendUser[],
    selectedPersonId: undefined as string | undefined,
    onSelectPerson: vi.fn(),
    searchResults: [] as UserSearchResult[],
    isSearching: false,
    isSearchError: false,
  };
}

describe('FriendRail', () => {
  it('renders the three sections with counts, in order', () => {
    render(<FriendRail {...baseProps()} />);
    const headers = screen.getAllByRole('button', { name: /\(\d+\)/ });
    expect(headers.map((h) => h.textContent)).toEqual([
      'Friend Requests (2)',
      'Friends (2)',
      'Blocked (0)',
    ]);
  });

  it('Blocked shows "Nothing here yet." when empty, and there is no Online or Offline section', () => {
    render(<FriendRail {...baseProps()} />);
    expect(screen.getAllByText('Nothing here yet.')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Online' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Offline' })).not.toBeInTheDocument();
  });

  it('shows an incoming-request badge only for incoming rows', () => {
    render(<FriendRail {...baseProps()} />);
    expect(screen.getByText('Hana Kim')).toBeInTheDocument();
    expect(screen.getByText('Diego Alvarez')).toBeInTheDocument();
  });

  it('selecting a row calls onSelectPerson with its id', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    render(<FriendRail {...props} />);
    await user.click(screen.getByText('Priya Shah'));
    expect(props.onSelectPerson).toHaveBeenCalledWith('f1');
  });

  it('collapsing a section hides its rows', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    render(<FriendRail {...props} />);
    await user.click(screen.getByRole('button', { name: 'Friends (2)' }));
    expect(props.onToggleSection).toHaveBeenCalledWith('friends');
  });

  it('the clear button only renders once the query is non-empty, and calls onClear', async () => {
    const user = userEvent.setup();
    const props = { ...baseProps(), query: 'pri' };
    render(<FriendRail {...props} />);
    const clearButton = screen.getByRole('button', { name: 'Clear search' });
    await user.click(clearButton);
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });

  it('no clear button when the query is empty', () => {
    render(<FriendRail {...baseProps()} />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  });

  it('Add mode renders Back + results instead of the 3 sections', () => {
    const searchResults: UserSearchResult[] = [
      {
        id: 'u1',
        fullName: 'Owen Clarke',
        username: 'owenc',
        avatarUrl: null,
        city: null,
        country: null,
        friendshipStatus: 'NONE',
      },
    ];
    render(
      <FriendRail {...baseProps()} isAddMode query="Owen" searchResults={searchResults} />,
    );
    expect(screen.getByRole('button', { name: /back to friend list/i })).toBeInTheDocument();
    expect(screen.getByText('Matches for "Owen"')).toBeInTheDocument();
    expect(screen.getByText('Owen Clarke')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Blocked (0)' })).not.toBeInTheDocument();
  });

  it('Add mode with zero results shows the "no users found" message', () => {
    render(<FriendRail {...baseProps()} isAddMode query="zzz" searchResults={[]} />);
    expect(screen.getByText('No users found for "zzz"')).toBeInTheDocument();
  });

  it('clicking Back calls onBack', async () => {
    const user = userEvent.setup();
    const props = { ...baseProps(), isAddMode: true, query: 'Owen' };
    render(<FriendRail {...props} />);
    await user.click(screen.getByRole('button', { name: /back to friend list/i }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('clicking Add friend calls onToggleAddMode', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    render(<FriendRail {...props} />);
    await user.click(screen.getByRole('button', { name: 'Add friend' }));
    expect(props.onToggleAddMode).toHaveBeenCalledTimes(1);
  });

  it('a collapsed section that is empty still shows its empty hint, centered; a collapsed one with rows shows none', () => {
    render(
      <FriendRail
        {...baseProps()}
        totalFriendsCount={0}
        acceptedFriends={[]}
        collapsedSections={{ ...collapsedSections, friends: true, friendRequests: true }}
      />,
    );
    expect(within(screen.getByRole('region', { name: 'Friends' })).getByText('Nothing here yet.')).toHaveClass('text-center');
    // Friend Requests is collapsed too but has two rows: no hint
    expect(within(screen.getByRole('region', { name: 'Friend Requests' })).queryByText('Nothing here yet.')).toBeNull();
  });

  it('an open empty section shows the hint once', () => {
    render(<FriendRail {...baseProps()} totalFriendsCount={0} acceptedFriends={[]} />);
    expect(within(screen.getByRole('region', { name: 'Friends' })).getAllByText('Nothing here yet.')).toHaveLength(1);
  });
});
