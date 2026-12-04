import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { GroupGeo } from './GroupGeoFields';
import { JoinGroupModal } from './JoinGroupModal';
import type { SuggestedGroupsViewModel } from './SuggestedGroupsList';

vi.mock('@/shared/hooks/usePlaceName', () => ({ usePlaceName: () => 'Vietnam - Hanoi' }));
// The country and region selects read the reference data over the network; the dialog's wiring of them is what is under test here.
vi.mock('./GroupGeoFields', () => ({
  GroupGeoFields: ({ value, onChange, idPrefix, leading }: { value: GroupGeo; onChange: (next: GroupGeo) => void; idPrefix: string; leading?: ReactNode }) => (
    <div data-testid={`${idPrefix}-geo`}>
      {leading}
      <span>{`place ${value.countryId ?? 'none'}/${value.regionId ?? 'none'}`}</span>
      <button type="button" onClick={() => onChange({ countryId: null, regionId: null })}>
        clear place
      </button>
    </div>
  ),
}));

function group(overrides: Partial<SuggestedGroup>): SuggestedGroup {
  return { id: 1, sportId: 5, groupName: 'Riverside Ballers', avatarUrl: null, memberCount: 12, countryId: 1, regionId: 101, broadcastContent: null, ...overrides };
}

const football: SportProfile = { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' };
const tennis: SportProfile = { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' };
const sportsByKey = { football, tennis } as Record<SportKey, SportProfile>;

const emptySuggestions: SuggestedGroupsViewModel = {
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
};

const baseProps = {
  isOpen: true,
  onClose: () => {},
  inputValue: '',
  onInputChange: () => {},
  onSearch: () => {},
  sport: 'football' as SportKey | null,
  onSportChange: () => {},
  sportOptions: [
    { key: 'football' as const, label: 'Football' },
    { key: 'tennis' as const, label: 'Tennis' },
  ],
  place: { countryId: 1, regionId: 101 },
  onPlaceChange: () => {},
  suggestions: emptySuggestions,
  sportsByKey,
  isRequestError: false,
};

describe('JoinGroupModal', () => {
  it('calls onInputChange as the user types', async () => {
    const user = userEvent.setup();
    const onInputChange = vi.fn();
    render(<JoinGroupModal {...baseProps} onInputChange={onInputChange} />);

    await user.type(screen.getByLabelText('Search groups'), 'a');
    expect(onInputChange).toHaveBeenCalledWith('a');
  });

  it('calls onSearch when pressing Enter or clicking the Search button', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<JoinGroupModal {...baseProps} onSearch={onSearch} />);

    await user.type(screen.getByLabelText('Search groups'), '{Enter}');
    expect(onSearch).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(onSearch).toHaveBeenCalledTimes(2);
  });

  it('opens on the suggestions: the same cards as the Groups page, in the given order, with no title over them', () => {
    render(
      <JoinGroupModal
        {...baseProps}
        suggestions={{ ...emptySuggestions, groups: [group({ id: 2, groupName: 'Second' }), group({ id: 1, groupName: 'First' })] }}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Join a group' });
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Second', 'First']);
    expect(within(dialog).getAllByText('Vietnam - Hanoi')).toHaveLength(2);
    expect(within(dialog).queryByText('Groups you may want to join')).not.toBeInTheDocument();
  });

  it('shows the place filter with the given place and reports a change', async () => {
    const user = userEvent.setup();
    const onPlaceChange = vi.fn();
    render(<JoinGroupModal {...baseProps} onPlaceChange={onPlaceChange} />);

    expect(screen.getByText('place 1/101')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'clear place' }));
    expect(onPlaceChange).toHaveBeenCalledWith({ countryId: null, regionId: null });
  });

  it('has a Sport dropdown in the filter row: "All sports" plus every active sport, the given one selected', () => {
    render(<JoinGroupModal {...baseProps} sport="tennis" />);
    const select = screen.getByLabelText('Sport');
    expect(select).toHaveValue('tennis');
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['All sports', 'Football', 'Tennis']);
    // it shares the row of the place filter: the same container holds the Sport select and the place fields
    expect(screen.getByTestId('join-group-geo')).toContainElement(select);
  });

  it('picking a sport, or All sports, reports it', async () => {
    const user = userEvent.setup();
    const onSportChange = vi.fn();
    render(<JoinGroupModal {...baseProps} sport={null} onSportChange={onSportChange} />);

    expect(screen.getByLabelText('Sport')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Sport'), 'football');
    expect(onSportChange).toHaveBeenLastCalledWith('football');
    await user.selectOptions(screen.getByLabelText('Sport'), '');
    expect(onSportChange).toHaveBeenLastCalledWith(null);
  });

  it('is as wide as the post dialog (35rem)', () => {
    render(<JoinGroupModal {...baseProps} />);
    expect(screen.getByRole('dialog', { name: 'Join a group' }).className).toContain('max-w-[35rem]');
  });

  it('Ask to join on a card sends that group name through the view model', async () => {
    const user = userEvent.setup();
    const onAskToJoin = vi.fn();
    render(<JoinGroupModal {...baseProps} suggestions={{ ...emptySuggestions, groups: [group({})], onAskToJoin }} />);

    await user.click(screen.getByRole('button', { name: 'Ask to join Riverside Ballers' }));
    expect(onAskToJoin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, groupName: 'Riverside Ballers', sportId: 5 }));
  });

  it('says "No groups found" for an empty result, and not while loading or after an error', () => {
    const { rerender } = render(<JoinGroupModal {...baseProps} />);
    expect(screen.getByText('No groups found.')).toBeInTheDocument();

    rerender(<JoinGroupModal {...baseProps} suggestions={{ ...emptySuggestions, isLoading: true }} />);
    expect(screen.queryByText('No groups found.')).not.toBeInTheDocument();

    rerender(<JoinGroupModal {...baseProps} suggestions={{ ...emptySuggestions, isError: true }} />);
    expect(screen.queryByText('No groups found.')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load suggested groups.");
  });

  it('shows the request error line when a request failed', () => {
    render(<JoinGroupModal {...baseProps} isRequestError />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't send the request. Try again.");
  });
});
