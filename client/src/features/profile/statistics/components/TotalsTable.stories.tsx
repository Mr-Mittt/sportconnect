import type { Meta, StoryObj } from '@storybook/react-vite';
import { COLUMNS, split, stats } from '../statisticsTestData';
import { TotalsTable } from './TotalsTable';

const meta = {
  title: 'Profile/Statistics/TotalsTable',
  component: TotalsTable,
  args: { columns: COLUMNS, totals: stats().totals },
  decorators: [
    (Story) => (
      <div className="max-w-[26rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TotalsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All, Ranking and Normal side by side; a win rate is a percentage, a difference is signed. */
export const Filled: Story = {};

/** A player with no counted game: dashes everywhere, never zeros. */
export const NoCountedGame: Story = { args: { totals: split({}, {}, {}) } };

/** A stat with no value yet (a win rate with no ranking game). */
export const StatWithNoValue: Story = {
  args: {
    totals: split(
      { games: 8, wins: 4, losses: 4, winRate: 0.5, scoreDiff: 6, sessions: 6 },
      { games: null, wins: null, losses: null, winRate: null, scoreDiff: null, sessions: null },
    ),
  },
};
