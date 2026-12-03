import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatisticsOffConfirmDialog } from './StatisticsOffConfirmDialog';

const meta = {
  title: 'Admin/StatisticsOffConfirmDialog',
  component: StatisticsOffConfirmDialog,
  args: {
    isOpen: true,
    onClose: () => {},
    onConfirm: () => {},
    isSubmitting: false,
    sportName: 'Badminton',
  },
} satisfies Meta<typeof StatisticsOffConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The switch-off is saving: both buttons are disabled. */
export const Submitting: Story = { args: { isSubmitting: true } };
