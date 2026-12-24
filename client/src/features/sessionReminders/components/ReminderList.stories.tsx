import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReminderList, type ReminderListItem } from './ReminderList';

const items: ReminderListItem[] = [
  {
    id: 1,
    sportLabel: 'Badminton',
    placeLabel: 'Court A',
    ruleText: 'From Fri, Dec 25 · 18:00 to Fri, Dec 25 · 20:00',
  },
  {
    id: 2,
    sportLabel: 'Badminton',
    placeLabel: 'Your region (Hanoi)',
    ruleText: 'Before Sat, Dec 26 · 12:00',
  },
  { id: 3, sportLabel: 'Football', placeLabel: 'Court B', ruleText: 'After Sun, Dec 27 · 07:00' },
];

const meta = {
  title: 'SessionReminders/ReminderList',
  component: ReminderList,
  args: {
    items,
    isLoading: false,
    isError: false,
    isAtLimit: false,
    deletingId: null,
    onAdd: () => {},
    onDetail: () => {},
    onDelete: () => {},
  },
} satisfies Meta<typeof ReminderList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three reminders, one per time rule, each with the three-dot menu (Detail, Delete). */
export const WithReminders: Story = {};
export const Empty: Story = { args: { items: [] } };
export const Loading: Story = { args: { items: [], isLoading: true } };
export const LoadError: Story = { args: { items: [], isError: true } };
/** Ten reminders: the add button gives way to the limit hint. */
export const LimitReached: Story = {
  args: {
    items: Array.from({ length: 10 }, (_, index) => ({ ...items[0]!, id: index + 1 })),
    isAtLimit: true,
  },
};
export const Deleting: Story = { args: { deletingId: 2 } };
