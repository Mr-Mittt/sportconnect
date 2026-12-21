import type { Meta, StoryObj } from '@storybook/react-vite';
import type { SportProfile } from '@/shared/types/sport';
import { UserInfoCard } from './UserInfoCard';

const sports: SportProfile[] = [
  { key: 'badminton', label: 'Badminton', iconUrl: null, colorRamp: 'teal' },
  { key: 'pickleball', label: 'Pickleball', iconUrl: null, colorRamp: 'coral' },
];

/**
 * FRIEND-4: the card a user name opens. One story per visual state: each friendship state's action area, the
 * caller's own card, loading and the load error.
 */
const meta = {
  title: 'Friends/UserInfoCard',
  component: UserInfoCard,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <div className="shadow-menu w-72 rounded-[10px] border-hairline border-border-strong bg-surface-2">
        <Story />
      </div>
    ),
  ],
  args: {
    name: 'Priya Shah',
    info: {
      id: 'priya',
      fullName: 'Priya Shah',
      username: 'priyashah',
      avatarUrl: null,
      coverUrl: null,
      bio: 'Plays most weekends. Always up for a doubles game after work.',
      activeSportIds: [1, 3],
    },
    sports,
    isLoading: false,
    isError: false,
    isSelf: false,
    relationship: { status: 'NONE', requestId: null },
    isActing: false,
    onAdd: () => {},
    onCancel: () => {},
    onAccept: () => {},
    onDecline: () => {},
    onChat: () => {},
    onRetry: () => {},
  },
} satisfies Meta<typeof UserInfoCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotFriends: Story = {};

export const RequestSent: Story = {
  args: { relationship: { status: 'PENDING_SENT', requestId: 'req-1' } },
};

export const RequestReceived: Story = {
  args: { relationship: { status: 'PENDING_RECEIVED', requestId: 'req-1' } },
};

export const Friends: Story = {
  args: { relationship: { status: 'FRIENDS', requestId: null } },
};

export const OwnCard: Story = {
  args: { isSelf: true },
};

export const ActionInFlight: Story = {
  args: { isActing: true, relationship: { status: 'PENDING_RECEIVED', requestId: 'req-1' } },
};

export const Loading: Story = {
  args: { info: undefined, relationship: undefined, sports: [], isLoading: true },
};

export const LoadError: Story = {
  args: { info: undefined, relationship: undefined, sports: [], isError: true },
};
