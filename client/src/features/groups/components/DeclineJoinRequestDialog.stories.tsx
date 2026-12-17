import type { Meta, StoryObj } from '@storybook/react-vite';
import { DeclineJoinRequestDialog } from './DeclineJoinRequestDialog';

const meta = {
  title: 'Groups/DeclineJoinRequestDialog',
  component: DeclineJoinRequestDialog,
  args: {
    isOpen: true,
    onClose: () => {},
    onConfirm: () => {},
    isSubmitting: false,
    requesterName: 'Priya Shah',
  },
} satisfies Meta<typeof DeclineJoinRequestDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The reason is optional: Decline is enabled with the box empty. */
export const Default: Story = {};

/** A long requester name wraps inside the centered title. */
export const LongName: Story = { args: { requesterName: 'Alexandria Montgomery-Featherstonehaugh' } };

export const Submitting: Story = { args: { isSubmitting: true } };
