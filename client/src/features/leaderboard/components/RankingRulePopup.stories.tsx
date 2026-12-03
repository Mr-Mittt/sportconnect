import type { Meta, StoryObj } from '@storybook/react-vite';
import { RankingRulePopup } from './RankingRulePopup';

const meta = {
  title: 'Leaderboard/RankingRulePopup',
  component: RankingRulePopup,
  args: {
    kind: 'SINGLE',
    sort: [
      { key: 'wins', dir: 'DESC' },
      { key: 'games', dir: 'ASC' },
    ],
    own: null,
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-72 justify-end p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RankingRulePopup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A member (or any viewer): the order in force and where it comes from, read-only. Click "Ranking rule". */
export const Member: Story = {};
/** The group's own rule, with its "listed from". */
export const GroupRule: Story = {
  args: { own: { require: [{ key: 'games', op: '>=', value: 5 }] } },
};
/** An owner or admin: Change goes to the Settings tab. */
export const OwnerOrAdmin: Story = { args: { onChange: () => {} } };
export const NeverBuilt: Story = { args: { sort: [] } };
