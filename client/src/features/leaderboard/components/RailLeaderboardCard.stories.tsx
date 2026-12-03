import type { Meta, StoryObj } from '@storybook/react-vite';
import type { LeaderboardEntry } from '@/shared/types/leaderboard';
import { entry } from '../leaderboardTestData';
import { RailLeaderboardCard } from './RailLeaderboardCard';

const NAMES = [
  'Linh Tran',
  'Minh Khoa',
  'An Pham',
  'Bao Nguyen',
  'Huy Le',
  'Mai Vo',
  'Nam Do',
  'Lan Bui',
  'Tuan Dang',
  'Hoa Ngo',
];
const PREV = [2, 1, 3, 6, null, 5, 6, 8, 9, 10];
const TEN: LeaderboardEntry[] = NAMES.map((name, index) =>
  entry(index + 1, PREV[index] ?? null, [[index === 3 ? 'me' : `u${index}`, name]]),
);

const meta = {
  title: 'Leaderboard/RailLeaderboardCard',
  component: RailLeaderboardCard,
  args: {
    status: 'filled',
    subtitle: 'Sunday Smashers · Group board',
    rows: TEN,
    pinned: null,
    isMine: (e: LeaderboardEntry) => e.players.some((p) => p.id === 'me'),
    meId: 'me',
    onRetry: () => {},
    onSeeAll: () => {},
  },
  decorators: [
    (Story) => (
      <div className="w-[20rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RailLeaderboardCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The group's board on the Groups page; I am in the ten (my row is tinted and marked "(You)"). */
export const GroupBoardInTheTen: Story = {};
/** The region board; I am outside the ten: a dashed divider, then my row. */
export const RegionBoardOutsideTheTen: Story = {
  args: {
    subtitle: 'Badminton · Vietnam, Hanoi · Region board',
    rows: TEN.map((e) => ({ ...e, players: [{ ...e.players[0], id: `x${e.rank}` }] })),
    pinned: entry(37, 41, [['me', 'Bao Nguyen']]),
  },
};
export const Empty: Story = { args: { status: 'empty', rows: [] } };
export const Loading: Story = { args: { status: 'loading', rows: [] } };
export const Error: Story = {
  args: { status: 'error', rows: [], error: new globalThis.Error('boom') },
};
export const NoSport: Story = { args: { status: 'noSport', subtitle: '', rows: [] } };
export const NoPlace: Story = { args: { status: 'noPlace', rows: [] } };
