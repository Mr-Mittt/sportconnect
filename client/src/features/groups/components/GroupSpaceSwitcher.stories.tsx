import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { Group } from '@/features/feed/types';
import { GroupSpaceSwitcher } from './GroupSpaceSwitcher';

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
    memberCount: 12,
    currentUserRole: 'MEMBER',
    createdAt: '2026-07-01T00:00:00Z',
    updatedAt: '2026-07-01T00:00:00Z',
    pinnedPosts: null,
    countryId: 1,
    regionId: 101,
    timezone: null,
    ...overrides,
  };
}

const twoGroups: Group[] = [
  group({ id: 1, groupName: 'Riverside Ballers', sportId: 5 }),
  group({ id: 2, groupName: 'FC Weekend Warriors', sportId: 5 }),
];

const meta = {
  title: 'Groups/GroupSpaceSwitcher',
  component: GroupSpaceSwitcher,
  args: { isLoading: false, isError: false, onRetry: () => {} },
} satisfies Meta<typeof GroupSpaceSwitcher>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllActiveWithGroups: Story = {
  args: {
    groups: twoGroups,
    selectedGroupId: null,
    onSelect: () => {},
    sportsByKey,
  },
};

export const SpecificGroupActive: Story = {
  args: {
    groups: twoGroups,
    selectedGroupId: 2,
    onSelect: () => {},
    sportsByKey,
  },
};

/** No joined group for the active sport — just the bare "All" pill; Join/Create live in GroupDiscoveryPanel. */
export const NoGroupsForSport: Story = {
  args: {
    groups: [],
    selectedGroupId: null,
    onSelect: () => {},
    sportsByKey,
  },
};

export const Loading: Story = {
  args: {
    groups: [],
    selectedGroupId: null,
    onSelect: () => {},
    sportsByKey,
    isLoading: true,
  },
};

export const ErrorState: Story = {
  args: {
    groups: [],
    selectedGroupId: null,
    onSelect: () => {},
    sportsByKey,
    isError: true,
  },
};

/** CLIENT-MOBILE-SUPPORT-3: below `md` the pills stay on one line and scroll sideways, the selected one in sight. */
export const PhoneOneScrollingLine: Story = {
  args: { groups: twoGroups, selectedGroupId: twoGroups[twoGroups.length - 1].id, onSelect: () => {}, sportsByKey },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
};
