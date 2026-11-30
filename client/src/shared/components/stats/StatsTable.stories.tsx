import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatsPlayers } from './StatsPlayers';
import { StatsTable, type StatsRow } from './StatsTable';

const columns = ['games', 'wins', 'losses', 'winRate', 'scoreDiff', 'sessions'];

const partners: StatsRow[] = [
  {
    key: 'a',
    who: <StatsPlayers players={[{ id: 'a', fullName: 'Linh Tran', avatarUrl: null }]} />,
    values: { games: 5, wins: 3, losses: 2, winRate: 0.6, scoreDiff: 12, sessions: 4 },
  },
  {
    key: 'b',
    who: <StatsPlayers players={[{ id: 'b', fullName: 'Minh Khoa', avatarUrl: null }]} />,
    values: { games: 3, wins: 1, losses: 2, winRate: 1 / 3, scoreDiff: -6, sessions: 3 },
  },
];

const meta = {
  title: 'Shared/StatsTable',
  component: StatsTable,
  args: {
    columns,
    rows: partners,
    subject: 'combo',
    firstColumnLabel: 'Partner',
    ariaLabel: 'Partners',
  },
  decorators: [
    (Story) => (
      <div className="max-w-[44rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StatsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Wide (from 640px of its own width): a table. Narrow: a card per row. This story is the table width. */
export const Partners: Story = {};

/** A phone width: a card per row, the stats as "label value" pairs, nothing scrolls sideways. */
export const PhoneCards: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[20rem] p-4">
        <Story />
      </div>
    ),
  ],
};

/** A pair: two overlapping avatars and "A & B". */
export const Pairs: Story = {
  args: {
    firstColumnLabel: 'Pair',
    ariaLabel: 'Pairs',
    rows: [
      {
        key: 'p',
        who: (
          <StatsPlayers
            players={[
              { id: 'me', fullName: 'Bao Nguyen', avatarUrl: null },
              { id: 'x', fullName: 'Linh Tran', avatarUrl: null },
            ]}
          />
        ),
        values: { games: 5, wins: 3, losses: 2, winRate: 0.6, scoreDiff: 12, sessions: 4 },
      },
    ],
  },
};

/** A stat with no value is an en dash (never a zero); a player the lookup does not know is a former player. */
export const StatWithNoValue: Story = {
  args: {
    rows: [
      {
        key: 'n',
        who: <StatsPlayers players={[{ id: 'n', fullName: null, avatarUrl: null }]} />,
        values: { games: 1, wins: 0, losses: 1, winRate: null, scoreDiff: null, sessions: 1 },
      },
    ],
  },
};

/** A single player's row shows the single-only Sessions stat (a combo row never does). */
export const SinglePlayerWithSessions: Story = {
  args: { subject: 'player', firstColumnLabel: 'Member' },
};
