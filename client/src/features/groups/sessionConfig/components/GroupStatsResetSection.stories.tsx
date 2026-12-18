import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeStatsResetData } from '../fixtures';
import { GroupStatsResetSection } from './GroupStatsResetSection';

const APPLIED = { groupId: 1, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' as const };

const meta = {
  title: 'Groups/GroupStatsResetSection',
  component: GroupStatsResetSection,
  args: { canEdit: true, data: makeStatsResetData() },
  decorators: [
    (Story) => (
      <div className="w-96 rounded-xl border-hairline border-border bg-surface-2 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GroupStatsResetSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No reset: the group counts every game; an owner or admin can pick a date, after a confirmation. */
export const NoReset: Story = {};

/** A reset is applied: the date it counts from, and a Clear button. */
export const Applied: Story = { args: { data: makeStatsResetData({ reset: APPLIED }) } };

/** The recount is running (PENDING, and FAILED looks the same): the field and the buttons are off. */
export const Recounting: Story = {
  args: { data: makeStatsResetData({ reset: { groupId: 1, resetDate: '2026-12-01', targetDate: '2026-12-10', resetState: 'PENDING' } }) },
};

/** A plain member reads the state and cannot change it. */
export const ReadOnlyMember: Story = { args: { canEdit: false, data: makeStatsResetData({ reset: APPLIED }) } };

/** The save failed: the line shows under the row. */
export const SaveFailed: Story = {
  args: { data: makeStatsResetData({ isError: true, errorText: 'Pick a date from the day the group was created up to today.' }) },
};
