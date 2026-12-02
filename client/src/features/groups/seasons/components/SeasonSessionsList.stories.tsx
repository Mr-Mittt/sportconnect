import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeSeasonSession } from '../seasonTestData';
import { SeasonSessionsList } from './SeasonSessionsList';

const sessions = [
  makeSeasonSession({
    sessionId: 1,
    title: 'Late rally',
    status: 'SCHEDULED',
    counted: false,
    scheduledStart: '2026-11-30T14:30:00Z',
    scheduledEndAt: '2026-11-30T16:00:00Z',
  }),
  makeSeasonSession({
    sessionId: 2,
    title: 'Club night',
    status: 'ONGOING',
    counted: false,
    scheduledStart: '2026-11-30T13:00:00Z',
    scheduledEndAt: '2026-11-30T15:00:00Z',
  }),
  makeSeasonSession({
    sessionId: 3,
    title: 'Monday night',
    scheduledStart: '2026-11-23T12:00:00Z',
    scheduledEndAt: '2026-11-23T14:00:00Z',
  }),
  makeSeasonSession({
    sessionId: 4,
    title: 'Friday friendly',
    status: 'CANCELLED',
    counted: false,
    scheduledStart: '2026-11-14T12:30:00Z',
    scheduledEndAt: '2026-11-14T14:30:00Z',
  }),
];

const meta = {
  title: 'Groups/Seasons/SeasonSessionsList',
  component: SeasonSessionsList,
  args: {
    mode: 'AUTO',
    sessions,
    isLoading: false,
    onRetry: () => {},
    hasMore: false,
    isFetchingMore: false,
    onLoadMore: () => {},
    canRemove: true,
    frozen: false,
    removingId: null,
    onRemove: () => {},
  },
  decorators: [
    (Story) => (
      <div className="max-w-[48rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonSessionsList>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An AUTO season for an owner or admin: every session in the dates, newest first, with Remove. */
export const Auto: Story = {};
export const Manual: Story = { args: { mode: 'MANUAL' } };
export const LoadMore: Story = { args: { hasMore: true } };
/** A member reads the rows without Remove. */
export const Member: Story = { args: { canRemove: false } };
/** A finalised or cancelled season: read-only. */
export const Frozen: Story = { args: { canRemove: false, frozen: true } };
export const Removing: Story = { args: { removingId: 3 } };
export const EmptyAuto: Story = { args: { sessions: [] } };
export const EmptyManual: Story = { args: { mode: 'MANUAL', sessions: [] } };
export const Loading: Story = { args: { isLoading: true, sessions: [] } };
export const LoadFailed: Story = {
  args: { errorText: 'This season is not available any more.', sessions: [] },
};
