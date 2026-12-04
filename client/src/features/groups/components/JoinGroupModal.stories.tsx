import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { JoinGroupModal } from './JoinGroupModal';
import type { SuggestedGroupsViewModel } from './SuggestedGroupsList';

function group(overrides: Partial<SuggestedGroup>): SuggestedGroup {
  return {
    id: 1,
    sportId: 5,
    groupName: 'Riverside Ballers',
    avatarUrl: null,
    memberCount: 12,
    countryId: 1,
    regionId: 101,
    broadcastContent: null,
    ...overrides,
  };
}

const football: SportProfile = { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' };
const tennis: SportProfile = { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' };
const sportOptions = [
  { key: 'football' as const, label: 'Football' },
  { key: 'tennis' as const, label: 'Tennis' },
  { key: 'basketball' as const, label: 'Basketball' },
];
const sportsByKey = { football, tennis } as Record<SportKey, SportProfile>;

const base: SuggestedGroupsViewModel = {
  groups: [
    group({ id: 1, groupName: 'Riverside Ballers', broadcastContent: 'Two spots open this Thursday!' }),
    group({ id: 2, groupName: 'FC Weekend Warriors', memberCount: 8, regionId: 102 }),
    group({ id: 3, sportId: 2, groupName: 'Downtown Aces', memberCount: 20 }),
  ],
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

const meta = {
  title: 'Groups/JoinGroupModal',
  component: JoinGroupModal,
  args: {
    isOpen: true,
    onClose: () => {},
    inputValue: '',
    onInputChange: () => {},
    onSearch: () => {},
    sport: 'football' as SportKey | null,
    onSportChange: () => {},
    sportOptions,
    place: { countryId: 1, regionId: 101 },
    onPlaceChange: () => {},
    suggestions: base,
    sportsByKey,
    isRequestError: false,
  },
} satisfies Meta<typeof JoinGroupModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The dialog opens on the suggestions (the same cards as the Groups page), filtered to the user's own region. */
export const Suggestions: Story = {};

/** A submitted name: the list narrows to the matches (the dialog has no title over the list in either state). */
export const SearchResults: Story = {
  args: { inputValue: 'ball', suggestions: { ...base, groups: [base.groups[0]!] } },
};

/** The Sport dropdown on "All sports": every active sport's groups. */
export const AllSports: Story = { args: { sport: null } };

/** The place cleared: the widest search. */
export const NoPlaceFilter: Story = { args: { sport: null, place: { countryId: null, regionId: null } } };

export const WithLoadMore: Story = { args: { suggestions: { ...base, hasMore: true } } };
export const RequestInFlight: Story = { args: { suggestions: { ...base, requestingGroupName: 'Riverside Ballers' } } };
export const Empty: Story = { args: { inputValue: 'nonexistent group', suggestions: { ...base, groups: [] } } };
export const Loading: Story = { args: { suggestions: { ...base, groups: [], isLoading: true } } };
export const LoadError: Story = { args: { suggestions: { ...base, groups: [], isError: true } } };
export const RequestErrorState: Story = { args: { isRequestError: true } };
