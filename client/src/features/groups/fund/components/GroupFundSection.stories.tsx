import type { Meta, StoryObj } from '@storybook/react-vite';
import { fundSettingData, fundState } from '../fundTestData';
import { GroupFundSection } from './GroupFundSection';

const NEVER_SET_UP = { setUp: false, enabled: false, treasurerId: null, treasurerName: null, balance: 0, openingBalance: null };

const meta = {
  title: 'Groups/Fund/GroupFundSection',
  component: GroupFundSection,
  args: {
    canEdit: true,
    data: fundSettingData(),
    currentUserId: 'user-me',
  },
  decorators: [(Story) => <div className="w-[28rem]"><Story /></div>],
} satisfies Meta<typeof GroupFundSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstEnable: Story = { args: { data: fundSettingData({ fund: fundState(NEVER_SET_UP) }) } };
export const FirstEnableFailed: Story = {
  args: {
    data: fundSettingData({
      fund: fundState(NEVER_SET_UP),
      switchFailed: true,
      switchErrorText: 'Choose a Treasurer before turning the fund on.',
    }),
  },
};
export const On: Story = {};
export const Off: Story = { args: { data: fundSettingData({ fund: fundState({ enabled: false }) }) } };
export const SwitchFailed: Story = { args: { data: fundSettingData({ switchFailed: true }) } };
export const ReadOnlyMember: Story = { args: { canEdit: false } };
export const Loading: Story = { args: { data: fundSettingData({ fund: undefined, isLoading: true }) } };
export const LoadError: Story = { args: { data: fundSettingData({ fund: undefined, isError: true }) } };
