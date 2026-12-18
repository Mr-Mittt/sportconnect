import type { Meta, StoryObj } from '@storybook/react-vite';
import { CountingFromLabel } from './CountingFromLabel';
import { ResetPendingNotice } from './ResetPendingNotice';

const meta = {
  title: 'Stats/ResetPendingNotice',
  component: ResetPendingNotice,
  args: { onRefresh: () => {} },
  decorators: [
    (Story) => (
      <div className="w-96 rounded-xl border-hairline border-border bg-surface-2 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ResetPendingNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The group's numbers are being recounted after a leaderboard reset (PENDING and FAILED read the same). */
export const Pending: Story = {};

export const Refreshing: Story = { args: { isRefreshing: true } };

/** The line over the member statistics and the leaderboard once the reset is applied. */
export const CountingFrom: Story = {
  render: () => <CountingFromLabel date="2026-12-10" />,
};
