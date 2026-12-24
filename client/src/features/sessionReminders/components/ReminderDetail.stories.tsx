import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReminderDetail } from './ReminderDetail';

const meta = {
  title: 'SessionReminders/ReminderDetail',
  component: ReminderDetail,
  args: {
    sportLabel: 'Badminton',
    placeLabel: 'Court A',
    ruleText: 'From Fri, Dec 25 · 18:00 to Fri, Dec 25 · 20:00',
    zoneId: 'Asia/Ho_Chi_Minh',
    createdAt: '2026-12-24T03:00:00Z',
    onBack: () => {},
  },
} satisfies Meta<typeof ReminderDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
