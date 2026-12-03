import type { Meta, StoryObj } from '@storybook/react-vite';
import { makeSeasonSession } from '../seasonTestData';
import { UnfinishedSessionsWarning } from './UnfinishedSessionsWarning';

const meta = {
  title: 'Groups/Seasons/UnfinishedSessionsWarning',
  component: UnfinishedSessionsWarning,
  args: {
    sessions: [
      makeSeasonSession({ sessionId: 1, title: 'Club night', status: 'ONGOING', counted: false }),
      makeSeasonSession({ sessionId: 2, title: 'Late rally', status: 'SCHEDULED', counted: false }),
    ],
    onFinaliseAnyway: () => {},
    onWait: () => {},
  },
  decorators: [
    (Story) => (
      <div className="max-w-[48rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof UnfinishedSessionsWarning>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TwoSessions: Story = {};
export const OneSession: Story = {
  args: {
    sessions: [
      makeSeasonSession({ sessionId: 1, title: 'Club night', status: 'ONGOING', counted: false }),
    ],
  },
};
/** The first three are named, the rest counted. */
export const ManySessions: Story = {
  args: {
    sessions: ['A', 'B', 'C', 'D', 'E'].map((title, index) =>
      makeSeasonSession({
        sessionId: index + 1,
        title: `Session ${title}`,
        status: 'SCHEDULED',
        counted: false,
      }),
    ),
  },
};
