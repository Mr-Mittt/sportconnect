import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuggestedGroupCard } from './SuggestedGroupCard';

const meta = {
  title: 'Groups/SuggestedGroupCard',
  component: SuggestedGroupCard,
  args: {
    group: {
      id: 1,
      sportId: 1,
      groupName: 'Harbour Smashers',
      description: 'Friendly doubles, all levels welcome.',
      avatarUrl: null,
      memberCount: 18,
      createdByFullName: 'Priya Shah',
      broadcast: {
        postId: 10,
        content: 'Two spots open for Thursday doubles!',
        createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
        broadcastEndTime: new Date(Date.now() + 48 * 3_600_000).toISOString(),
        authorId: 'user-2',
        authorFullName: 'Priya Shah',
        authorAvatarUrl: null,
      },
    },
    ramp: 'teal',
    isRequesting: false,
    onAskToJoin: () => {},
  },
} satisfies Meta<typeof SuggestedGroupCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithBroadcast: Story = {};
export const WithoutBroadcast: Story = {
  args: { group: { ...meta.args.group, broadcast: null, description: null } },
};
export const Requesting: Story = { args: { isRequesting: true } };
