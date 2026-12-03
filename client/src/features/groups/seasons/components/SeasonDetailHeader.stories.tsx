import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeSeason } from '../seasonTestData';
import { SeasonDetailHeader } from './SeasonDetailHeader';

const meta = {
  title: 'Groups/Seasons/SeasonDetailHeader',
  component: SeasonDetailHeader,
  args: {
    season: makeSeason(),
    canManage: true,
    now: new Date('2026-12-05T00:00:00Z'),
    onEdit: () => {},
    onCancel: () => {},
    canFinalise: false,
    onFinalise: () => {},
  },
  decorators: [
    (Story) => (
      <div className="max-w-[48rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonDetailHeader>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Scheduled and not started: Edit and Cancel season for an owner or admin. */
export const Scheduled: Story = {};
export const Ongoing: Story = {
  args: { season: makeSeason({ status: 'ONGOING', inheritRanks: true }) },
};
export const OngoingManual: Story = {
  args: {
    season: makeSeason({ status: 'ONGOING', collectionMode: 'MANUAL', linkedSessionCount: 3 }),
  },
};
export const Completed: Story = { args: { season: makeSeason({ status: 'COMPLETED' }) } };
/** A completed season an owner or admin can finalise at once. */
export const CompletedFinalisable: Story = {
  args: { season: makeSeason({ status: 'COMPLETED' }), canFinalise: true },
};
export const Finalised: Story = {
  args: { season: makeSeason({ status: 'FINALISED', finalisedAt: '2026-12-31T10:00:00Z' }) },
};
export const Cancelled: Story = { args: { season: makeSeason({ status: 'CANCELLED' }) } };
/** A member sees the header with no action. */
export const Member: Story = { args: { canManage: false } };
