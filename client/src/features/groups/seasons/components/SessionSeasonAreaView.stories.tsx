import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeFittingSeason } from '../seasonTestData';
import { SessionSeasonAreaView } from './SessionSeasonAreaView';

const meta = {
  title: 'Groups/Seasons/SessionSeasonAreaView',
  component: SessionSeasonAreaView,
  args: { state: { kind: 'loading' }, onAction: () => {}, isPending: false },
  decorators: [
    (Story) => (
      <div className="max-w-[35rem] border-hairline rounded-xl border-border bg-surface-2 p-4 pb-12">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SessionSeasonAreaView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An owner or admin of a session that is in the season (linked, or an AUTO season that has not taken it out): Remove from season. */
export const InSeason: Story = {
  args: { state: { kind: 'manager', action: 'REMOVE', season: makeFittingSeason() } },
};
/** A MANUAL season that does not have the session yet. */
export const AddToSeason: Story = {
  args: {
    state: {
      kind: 'manager',
      action: 'ADD',
      season: makeFittingSeason({ collectionMode: 'MANUAL', inSeason: false }),
    },
  },
};
/** An AUTO season that took the session out. */
export const ReAddToSeason: Story = {
  args: {
    state: { kind: 'manager', action: 'READD', season: makeFittingSeason({ inSeason: false }) },
  },
};
export const Saving: Story = {
  args: {
    state: { kind: 'manager', action: 'REMOVE', season: makeFittingSeason() },
    isPending: true,
  },
};
export const Failed: Story = {
  args: {
    state: {
      kind: 'manager',
      action: 'ADD',
      season: makeFittingSeason({ collectionMode: 'MANUAL', inSeason: false }),
    },
    errorText: 'That session ends outside the season.',
  },
};
/** No season runs on the session's time: hover or focus the disabled button for the tip. */
export const NoSeasonFits: Story = {
  args: { state: { kind: 'managerDisabled', reason: 'NO_SEASON' } },
};
export const Draft: Story = { args: { state: { kind: 'managerDisabled', reason: 'DRAFT' } } };
export const Cancelled: Story = {
  args: { state: { kind: 'managerDisabled', reason: 'CANCELLED' } },
};
/** A member sees the hint only. */
export const MemberInSeason: Story = {
  args: { state: { kind: 'member', season: makeFittingSeason() } },
};
export const MemberNoSeason: Story = { args: { state: { kind: 'member', season: null } } };
export const Loading: Story = {};
export const Unavailable: Story = { args: { state: { kind: 'error' } } };
