import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReminderRow } from './ReminderRow';

const meta = {
  title: 'SessionReminders/ReminderRow',
  component: ReminderRow,
  args: {
    sportLabel: 'Badminton',
    placeLabel: 'Court A',
    ruleText: 'From Fri, Dec 25 · 18:00 to Fri, Dec 25 · 20:00',
    isDeleting: false,
    onDetail: () => {},
    onDelete: () => {},
  },
} satisfies Meta<typeof ReminderRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Window: Story = {};
export const Region: Story = {
  args: { placeLabel: 'Your region (Hanoi)', ruleText: 'Before Sat, Dec 26 · 12:00' },
};
export const Deleting: Story = { args: { isDeleting: true } };
