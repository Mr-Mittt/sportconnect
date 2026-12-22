import type { Meta, StoryObj } from '@storybook/react-vite';
import { AdminFeedbackRow } from './AdminFeedbackRow';

const meta = {
  title: 'Admin/AdminFeedbackRow',
  component: AdminFeedbackRow,
  decorators: [
    (Story) => (
      <ul className="max-w-xl">
        <Story />
      </ul>
    ),
  ],
  args: {
    item: {
      id: 'f1',
      userId: 'u1',
      senderName: 'Jordan Lee',
      avatarUrl: null,
      message: 'The group page is great.\nCould the leaderboard show last season too?',
      pagePath: '/groups/12',
      createdAt: '2026-12-22T07:05:00Z',
    },
  },
} satisfies Meta<typeof AdminFeedbackRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const UnknownSender: Story = { args: { item: { ...meta.args.item, senderName: null } } };

export const LongUnbrokenText: Story = {
  args: {
    item: {
      ...meta.args.item,
      message: 'x'.repeat(300),
      pagePath: '/a/very/long/path/' + 'segment/'.repeat(12),
    },
  },
};
