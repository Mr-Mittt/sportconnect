import type { Meta, StoryObj } from '@storybook/react-vite';
import type { EffectiveStatsConfig } from '../types';
import { GroupStatsListPart } from './GroupStatsListPart';

const effective: EffectiveStatsConfig = {
  columns: ['games', 'wins', 'losses', 'winRate', 'scoreFor', 'sessions'],
  config: { sessions: { when: ['joined'], combine: 'OR' } },
  off: { winDiff: 'NOT_IN_LIST', scoreAgainst: 'SPORT_DISABLED', scoreDiff: 'OPERAND_DISABLED' },
};

const meta = {
  title: 'Groups/Settings/GroupStatsListPart',
  component: GroupStatsListPart,
  args: {
    effective,
    canEdit: true,
    disabled: false,
    sportColumns: ['games', 'wins', 'losses', 'winDiff'],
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
} satisfies Meta<typeof GroupStatsListPart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An owner or admin: a switch per stat, the sport's off stats read-only with their reason, the sessions options under Sessions. */
export const Owner: Story = {};
/** The sport's own list is not known yet: "Reset to default" is disabled. */
export const SportListUnknown: Story = { args: { sportColumns: null } };
/** A member: the list as text. */
export const Member: Story = { args: { canEdit: false } };
/** The group's switch is off: read-only for everyone. */
export const GroupSwitchOff: Story = { args: { disabled: true } };
export const SavingFailed: Story = {
  args: {
    errorText:
      'Won is used by the Single ranking rule of this group. Change or remove the rule first.',
  },
};
