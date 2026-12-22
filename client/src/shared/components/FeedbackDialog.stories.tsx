import type { Meta, StoryObj } from '@storybook/react-vite';
import { FeedbackDialog } from './FeedbackDialog';

const meta = {
  title: 'Shared/FeedbackDialog',
  component: FeedbackDialog,
  args: {
    isOpen: true,
    onClose: () => {},
    onSubmit: () => {},
    isSubmitting: false,
    isSent: false,
    errorMessage: null,
  },
} satisfies Meta<typeof FeedbackDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Sending: Story = { args: { isSubmitting: true } };

export const RateLimited: Story = {
  args: { errorMessage: 'You have sent a lot of feedback. You can send more in 600 seconds.' },
};

export const Sent: Story = { args: { isSent: true } };
