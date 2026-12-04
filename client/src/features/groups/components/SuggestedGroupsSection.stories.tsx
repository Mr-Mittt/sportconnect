import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SuggestedGroupsSection, type SuggestedGroupsViewModel } from './SuggestedGroupsSection';

const sportsByKey = {
  badminton: { key: 'badminton', label: 'Badminton', iconUrl: '', colorRamp: 'teal' },
} as Record<SportKey, SportProfile>;

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const withBroadcast: SuggestedGroup = {
  id: 1,
  sportId: 1,
  groupName: 'Harbour Smashers',
  description: 'Friendly doubles, all levels welcome.',
  avatarUrl: null,
  memberCount: 18,
  createdByFullName: 'Priya Shah',
  broadcast: {
    postId: 10,
    content: 'Two spots open for Thursday doubles! Bring your own racket, shuttles are on us.',
    createdAt: hoursAgo(2),
    broadcastEndTime: hoursAgo(-48),
    authorId: 'user-2',
    authorFullName: 'Priya Shah',
    authorAvatarUrl: null,
  },
};
const withoutBroadcast: SuggestedGroup = {
  ...withBroadcast,
  id: 2,
  groupName: 'Dawn Shuttlers',
  description: null,
  memberCount: 6,
  broadcast: null,
};
const longText: SuggestedGroup = {
  ...withBroadcast,
  id: 3,
  groupName: 'The Extraordinarily Long Named Lakeside Weekend Rally Club',
  description:
    'A long description that goes on and on about our courts, our schedule, our rules and the coffee afterwards. '.repeat(
      3,
    ),
  broadcast: { ...withBroadcast.broadcast!, content: 'A very long broadcast. '.repeat(30) },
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
