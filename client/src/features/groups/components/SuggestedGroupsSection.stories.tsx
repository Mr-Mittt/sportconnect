import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { SuggestedGroupsViewModel } from './SuggestedGroupsList';
import { SuggestedGroupsSection } from './SuggestedGroupsSection';

const sportsByKey = {
  badminton: { key: 'badminton', label: 'Badminton', iconUrl: '', colorRamp: 'teal' },
} as Record<SportKey, SportProfile>;

const withBroadcast: SuggestedGroup = {
  id: 1,
  sportId: 1,
  groupName: 'Harbour Smashers',
  avatarUrl: null,
  memberCount: 18,
  countryId: 1,
  regionId: 101,
  broadcastContent: 'Two spots open for Thursday doubles! Bring your own racket, shuttles are on us.',
};
const withoutBroadcast: SuggestedGroup = { ...withBroadcast, id: 2, groupName: 'Dawn Shuttlers', memberCount: 6, regionId: 102, broadcastContent: null };
const longText: SuggestedGroup = {
  ...withBroadcast,
  id: 3,
  groupName: 'The Extraordinarily Long Named Lakeside Weekend Rally Club',
  broadcastContent: 'A very long broadcast. '.repeat(30),
};

const base: SuggestedGroupsViewModel = {
  groups: [withBroadcast, withoutBroadcast],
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
  title: 'Groups/SuggestedGroupsSection',
  component: SuggestedGroupsSection,
  args: { suggestions: base, sportsByKey },
} satisfies Meta<typeof SuggestedGroupsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group with its newest broadcast, and one without. */
export const Default: Story = {};
/** Clamped description and broadcast; the long name truncates. */
export const LongText: Story = { args: { suggestions: { ...base, groups: [longText] } } };
export const Loading: Story = { args: { suggestions: { ...base, groups: [], isLoading: true } } };
export const LoadError: Story = { args: { suggestions: { ...base, groups: [], isError: true } } };
export const WithLoadMore: Story = { args: { suggestions: { ...base, hasMore: true } } };
export const LoadingMore: Story = {
  args: { suggestions: { ...base, hasMore: true, isLoadingMore: true } },
};
export const LoadMoreError: Story = {
  args: { suggestions: { ...base, hasMore: true, isLoadMoreError: true } },
};
/** One card's join request in flight: only that button is disabled. */
export const Requesting: Story = {
  args: { suggestions: { ...base, requestingGroupName: 'Harbour Smashers' } },
};
/** Renders nothing: the section is hidden when there is nothing to suggest. */
export const Empty: Story = { args: { suggestions: { ...base, groups: [] } } };
