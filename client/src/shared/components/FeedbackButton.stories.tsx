import type { Meta, StoryObj } from '@storybook/react-vite';
import { FeedbackButton } from './FeedbackButton';

const meta = {
  title: 'Shared/FeedbackButton',
  component: FeedbackButton,
  args: { onClick: () => {} },
} satisfies Meta<typeof FeedbackButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The `NavTabs` row entry (md and up). */
export const Labeled: Story = { args: { variant: 'labeled' } };

/** The phone TopBar entry (below md), icon only with an aria-label. */
export const Icon: Story = { args: { variant: 'icon' } };
