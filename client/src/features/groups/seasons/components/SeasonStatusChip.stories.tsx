import type { Meta, StoryObj } from '@storybook/react-vite';
import { SeasonStatusChip } from './SeasonStatusChip';

const meta = {
  title: 'Groups/Seasons/SeasonStatusChip',
  component: SeasonStatusChip,
  args: { status: 'ONGOING' },
} satisfies Meta<typeof SeasonStatusChip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Scheduled: Story = { args: { status: 'SCHEDULED' } };
export const Ongoing: Story = {};
export const Completed: Story = { args: { status: 'COMPLETED' } };
/** A lock instead of the dot. */
export const Finalised: Story = { args: { status: 'FINALISED' } };
export const Cancelled: Story = { args: { status: 'CANCELLED' } };
