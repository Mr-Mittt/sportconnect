import type { Meta, StoryObj } from '@storybook/react-vite';
import { RankChange } from './RankChange';

const meta = {
  title: 'Leaderboard/RankChange',
  component: RankChange,
  args: { rank: 2, prevRank: 5 },
} satisfies Meta<typeof RankChange>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MovedUp: Story = {};
export const MovedDown: Story = { args: { rank: 5, prevRank: 4 } };
/** Drawn as nothing (spoken as "Unchanged since the last build"). */
export const Unchanged: Story = { args: { rank: 3, prevRank: 3 } };
/** No previous rank: nothing at all, no "new" badge. */
export const NoPreviousRank: Story = { args: { rank: 4, prevRank: null } };
/** CLIENT-SESSION-68: on a finalised season's board the move is since the season started (the screen-reader sentence changes). */
export const MovedUpSinceSeasonStart: Story = { args: { rank: 1, prevRank: 4, since: 'start' } };
