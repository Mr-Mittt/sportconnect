import type { Meta, StoryObj } from '@storybook/react-vite';
import { seasonDefaults } from '../seasonTestData';
import { SeasonRuleSummary } from './SeasonRuleSummary';

const meta = {
  title: 'Groups/Seasons/SeasonRuleSummary',
  component: SeasonRuleSummary,
  args: { statsConfig: seasonDefaults.statsConfig, rankingRule: seasonDefaults.rankingRule },
  decorators: [
    (Story) => (
      <div className="max-w-[36rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonRuleSummary>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The stat list as chips and the rule per board kind in words, read-only with the "comes from the group" tip. */
export const Default: Story = {};
/** A sport with no Pair board has no Pair line; a kind with no rule says so. */
export const NoRule: Story = { args: { statsConfig: {}, rankingRule: { SINGLE: undefined } } };
