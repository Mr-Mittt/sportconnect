import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeStatisticsSettingData } from '../fixtures';
import { GroupStatisticsSection } from './GroupStatisticsSection';

const meta = {
  title: 'Groups/GroupStatisticsSection',
  component: GroupStatisticsSection,
  args: { canEdit: true, data: makeStatisticsSettingData({ statisticsEnabled: false }) },
  decorators: [
    (Story) => (
      <div className="w-96 rounded-xl border-hairline border-border bg-surface-2 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GroupStatisticsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The group's switch is off (the default): an owner or admin can turn it on, after a confirmation. */
export const Off: Story = {};

export const On: Story = { args: { data: makeStatisticsSettingData({ statisticsEnabled: true }) } };

/** A plain member reads the state and cannot change it. */
export const ReadOnlyMember: Story = {
  args: { canEdit: false, data: makeStatisticsSettingData({ statisticsEnabled: true }) },
};

/** The save failed: the switch keeps the saved state and the line shows under it. */
export const SaveFailed: Story = {
  args: {
    data: makeStatisticsSettingData({
      statisticsEnabled: true,
      isError: true,
      errorText: 'Statistics are not available for this group’s sport.',
    }),
  },
};
