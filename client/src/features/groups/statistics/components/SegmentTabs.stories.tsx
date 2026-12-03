import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SegmentTabs } from './SegmentTabs';

const meta = {
  title: 'Groups/Statistics/SegmentTabs',
  component: SegmentTabs,
  args: { ariaLabel: 'Statistics', active: 'members', onChange: () => {}, segments: [] },
  decorators: [
    (Story) => (
      <div className="max-w-[34rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SegmentTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

function ThreeSegmentsDemo() {
  const [active, setActive] = useState('members');
  return (
    <SegmentTabs
      ariaLabel="Statistics"
      active={active}
      onChange={setActive}
      segments={[
        { key: 'members', label: 'Members' },
        { key: 'board', label: 'Leaderboard' },
        { key: 'seasons', label: 'Seasons' },
      ]}
    />
  );
}

/** Centred in the card. Once CLIENT-SESSION-42 and 43 add their segments: Members, Leaderboard, Seasons. */
export const ThreeSegments: Story = { render: () => <ThreeSegmentsDemo /> };

/** Today: only Members exists, so nothing is drawn. */
export const OnlyMembers: Story = { args: { segments: [{ key: 'members', label: 'Members' }] } };
