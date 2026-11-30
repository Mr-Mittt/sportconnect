import type { Meta, StoryObj } from '@storybook/react-vite';
import { COLUMNS, group, player, split } from '../statisticsTestData';
import { StatsGroupList } from './StatsGroupList';

const meta = {
  title: 'Profile/Statistics/StatsGroupList',
  component: StatsGroupList,
  args: {
    kind: 'partners',
    columns: COLUMNS,
    rows: [group('a', 'Linh Tran', 5, 3), group('b', 'Minh Khoa', 3, 1)],
    total: 25,
    hasNextPage: true,
    isFetchingNextPage: false,
    isPageError: false,
    onLoadMore: () => {},
  },
  decorators: [
    (Story) => (
      <div className="max-w-[44rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StatsGroupList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Badminton: one teammate each. "2 of 25" and a Load more for the next page. */
export const Partners: Story = {};

/** Football: a team's players, the asking player included. */
export const Pairs: Story = {
  args: {
    kind: 'pairs',
    total: 1,
    hasNextPage: false,
    rows: [
      {
        players: [player('me', 'Bao Nguyen'), player('x', 'Linh Tran')],
        values: split({ games: 5, wins: 3, losses: 2, winRate: 0.6, scoreDiff: 12, sessions: 4 }),
      },
    ],
  },
};

export const LoadingMore: Story = { args: { isFetchingNextPage: true } };
export const LoadMoreFailed: Story = { args: { isPageError: true } };
