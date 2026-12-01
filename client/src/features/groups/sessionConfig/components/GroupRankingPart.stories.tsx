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
/** No rule of its own: the sport's rule shows, and Reset to default is disabled (the form already is it). */
export const SportRule: Story = {
  args: {
    hasOwn: false,
    sort: [
      { key: 'wins', dir: 'DESC' },
      { key: 'winRate', dir: 'DESC' },
    ],
    require: [{ key: 'games', op: '>=', value: 3 }],
    sportRule: {
      sort: [
        { key: 'wins', dir: 'DESC' },
        { key: 'winRate', dir: 'DESC' },
      ],
      require: [{ key: 'games', op: '>=', value: 3 }],
    },
  },
};
/** The group's own rule differs from the sport's: Reset to default fills the form with the sport's (Save then removes the group's own rule). */
export const OwnRuleWithSportRule: Story = {
  args: {
    sportRule: {
      sort: [
        { key: 'wins', dir: 'DESC' },
        { key: 'winRate', dir: 'DESC' },
      ],
      require: [{ key: 'games', op: '>=', value: 3 }],
    },
  },
};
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
