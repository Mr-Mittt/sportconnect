import type { Meta, StoryObj } from '@storybook/react-vite';
import { GroupRankingPart } from './GroupRankingPart';

const meta = {
  title: 'Groups/Settings/GroupRankingPart',
  component: GroupRankingPart,
  args: {
    kind: 'SINGLE',
    collected: ['games', 'wins', 'losses', 'winRate', 'sessions'],
    sort: [
      { key: 'wins', dir: 'DESC' },
      { key: 'games', dir: 'ASC' },
    ],
    require: [{ key: 'games', op: '>=', value: 5 }],
    hasOwn: true,
    noRuleKnown: false,
    canEdit: true,
    disabled: false,
    onSave: () => {},
    onReset: () => {},
    isSaving: false,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[28rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GroupRankingPart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The group's own rule: four slots, a dropdown and a High first / Low first toggle each, "Listed from 5 games". */
export const OwnRule: Story = {};
/** No rule of its own: the order the board was built with (the sport's), and "Use the sport's rule" is disabled. */
export const SportRule: Story = { args: { hasOwn: false } };
/** The Pair board: no Sessions in the dropdowns (single only). */
export const PairRanking: Story = { args: { kind: 'PARTNER' } };
export const NoRuleKnown: Story = {
  args: { hasOwn: false, noRuleKnown: true, sort: [], require: [] },
};
export const WeightedScoreRule: Story = {
  args: {
    sort: [
      { sum: { wins: 3, games: 1 }, dir: 'DESC' },
      { key: 'wins', dir: 'DESC' },
    ],
  },
};
export const Member: Story = { args: { canEdit: false } };
export const SavingFailed: Story = {
  args: { errorText: "Lost is not one of the group's collected stats." },
};
