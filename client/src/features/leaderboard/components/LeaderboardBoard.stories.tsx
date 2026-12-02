import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useAuthStore } from '@/app/authStore';
import { board, entry, TIED_ENTRIES } from '../leaderboardTestData';
import { LeaderboardBoard } from './LeaderboardBoard';

function SignedInAs({ id, children }: { id: string; children: React.ReactNode }) {
  useEffect(() => {
    useAuthStore.setState({ user: { id } as never });
    return () => useAuthStore.setState({ user: null });
  }, [id]);
  return <>{children}</>;
}

const meta = {
  title: 'Leaderboard/LeaderboardBoard',
  component: LeaderboardBoard,
  args: {
    board: board(),
    entries: TIED_ENTRIES,
    hasNextPage: false,
    isFetchingNextPage: false,
    isPageError: false,
    onLoadMore: () => {},
  },
  decorators: [
    (Story) => (
      <SignedInAs id="u2">
        <div className="max-w-[44rem] p-4">
          <Story />
        </div>
      </SignedInAs>
    ),
  ],
} satisfies Meta<typeof LeaderboardBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ties: 1, 1, 3. The signed-in user (Bao Nguyen) is tinted and marked "(You)". A card per entry; a table from 640px of its own width. */
export const Ties: Story = {};
export const PhoneCards: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[20rem] p-4">
        <Story />
      </div>
    ),
  ],
};
/** I am not on the loaded pages: my row is pinned under them after a dashed divider. */
export const OutsideThePage: Story = {
  args: {
    board: board(TIED_ENTRIES.slice(0, 2), {
      me: entry(37, 41, [['u2', 'Bao Nguyen']], [4, 12, 0.333]),
    }),
    entries: TIED_ENTRIES.slice(0, 2),
    hasNextPage: true,
  },
};
export const PairsBoard: Story = {
  args: {
    board: board(
      [
        entry(1, 1, [
          ['u2', 'Bao Nguyen'],
          ['u9', 'An Pham'],
        ]),
        entry(2, 3, [
          ['u4', 'Hoa Vu'],
          ['u5', 'Nam Do'],
        ]),
      ],
      {},
      'PARTNER',
    ),
    entries: [
      entry(1, 1, [
        ['u2', 'Bao Nguyen'],
        ['u9', 'An Pham'],
      ]),
      entry(2, 3, [
        ['u4', 'Hoa Vu'],
        ['u5', 'Nam Do'],
      ]),
    ],
  },
};
/** A weighted-sum sort key is one "Score" column. */
export const WeightedScore: Story = {
  args: {
    board: board(TIED_ENTRIES, {
      sort: [
        { sum: { wins: 3, games: 1 }, dir: 'DESC' },
        { key: 'games', dir: 'DESC' },
      ],
    }),
  },
};
export const LoadMoreFailed: Story = { args: { hasNextPage: true, isPageError: true } };

/** The first three places: gold (1.5x), silver (1.25x) and bronze, with the rank number beside the medal; rank 4 has none. */
export const Podium: Story = {
  args: {
    board: board([
      entry(1, 2, [['a', 'Linh Tran']]),
      entry(2, 1, [['b', 'Bao Nguyen']]),
      entry(3, 3, [['c', 'Minh Khoa']]),
      entry(4, null, [['d', 'An Pham']]),
    ]),
    entries: [
      entry(1, 2, [['a', 'Linh Tran']]),
      entry(2, 1, [['b', 'Bao Nguyen']]),
      entry(3, 3, [['c', 'Minh Khoa']]),
      entry(4, null, [['d', 'An Pham']]),
    ],
  },
};

/** CLIENT-SESSION-68, a finalised season that started from the group's ranks: a Started column (a "Started: #N" pair on a card), the arrow is the move since the start, and a subject with no initial rank has a dash and no arrow. */
export const SinceSeasonStart: Story = {
  args: {
    sinceStart: true,
    board: board(),
    entries: [
      { ...entry(1, 2, [['u1', 'Linh Tran']]), initRank: 4 },
      { ...entry(2, 1, [['u2', 'Bao Nguyen']]), initRank: 2 },
      { ...entry(3, null, [['u3', 'Minh Khoa']], [8, 12, 0.667]), initRank: null },
    ],
  },
};
export const SinceSeasonStartPhone: Story = {
  ...SinceSeasonStart,
  decorators: PhoneCards.decorators,
};
