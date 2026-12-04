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
      avatarUrl: null,
      memberCount: 18,
      countryId: 1,
      regionId: 101,
      broadcastContent: 'Two spots open for Thursday doubles!',
    },
    ramp: 'teal',
    isRequesting: false,
    onAskToJoin: () => {},
  },
} satisfies Meta<typeof SuggestedGroupCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name, "{country} - {region}", the member count with Ask to join on the same line, and the broadcast text only. */
export const WithBroadcast: Story = {};
export const WithoutBroadcast: Story = { args: { group: { ...meta.args.group, broadcastContent: null } } };
export const LongText: Story = {
  args: {
    group: {
      ...meta.args.group,
      groupName: 'The Extraordinarily Long Named Lakeside Weekend Rally Club',
      broadcastContent: 'A very long broadcast. '.repeat(30),
    },
  },
};
export const Requesting: Story = { args: { isRequesting: true } };
