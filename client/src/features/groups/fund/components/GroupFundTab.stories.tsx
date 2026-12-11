import type { Meta, StoryObj } from '@storybook/react-vite';
import { fundState } from '../fundTestData';
import { GroupFundTab } from './GroupFundTab';

const meta = {
  title: 'Groups/Fund/GroupFundTab',
  component: GroupFundTab,
  args: {
    fund: fundState(),
    isLoading: false,
    isError: false,
    onRetry: () => {},
    currentUserRole: 'group_member',
    onOpenSettings: () => {},
  },
  decorators: [(Story) => <div className="w-96"><Story /></div>],
} satisfies Meta<typeof GroupFundTab>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {};
export const EnabledYouAreTreasurer: Story = { args: { fund: fundState({ treasurer: true }) } };
export const DisabledForAnAdmin: Story = { args: { fund: fundState({ enabled: false }), currentUserRole: 'group_admin' } };
export const NeverSetUp: Story = { args: { fund: fundState({ setUp: false, enabled: false }), currentUserRole: 'group_owner' } };
export const Loading: Story = { args: { fund: undefined, isLoading: true } };
export const LoadError: Story = { args: { fund: undefined, isError: true } };
