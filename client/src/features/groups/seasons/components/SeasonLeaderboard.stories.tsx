import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useAuthStore } from '@/app/authStore';
import { leaderboardKeys } from '@/features/leaderboard/leaderboardKeys';
import { board, entry } from '@/features/leaderboard/leaderboardTestData';
import type { LeaderboardResponse } from '@/shared/types/leaderboard';
import { makeSeason } from '../seasonTestData';
import { SeasonLeaderboard } from './SeasonLeaderboard';

const withInit = (
  rank: number,
  prevRank: number | null,
  initRank: number | null,
  id: string,
  name: string,
) => ({ ...entry(rank, prevRank, [[id, name]]), initRank });

function seeded(single: LeaderboardResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(
    leaderboardKeys.board({ type: 'season', groupId: 7, seasonId: 1 }, 'SINGLE'),
    {
      pages: [single],
      pageParams: [null],
    },
  );
  return client;
}

function SignedInAs({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    useAuthStore.setState({ user: { id: 'u2' } as never });
    return () => useAuthStore.setState({ user: null });
  }, []);
  return <>{children}</>;
}

const LADDER = board([
  withInit(1, 2, null, 'u1', 'Linh Tran'),
  withInit(1, 1, null, 'u2', 'Bao Nguyen'),
  withInit(3, null, null, 'u3', 'Minh Khoa'),
]);
const FINAL = board(
  [
    withInit(1, 2, 4, 'u1', 'Linh Tran'),
    withInit(2, 1, 1, 'u2', 'Bao Nguyen'),
    withInit(3, 3, null, 'u3', 'Minh Khoa'),
  ],
  { rankedAt: '2026-12-02T00:05:00Z' },
);

const meta = {
  title: 'Groups/Seasons/SeasonLeaderboard',
  component: SeasonLeaderboard,
  args: { groupId: 7, season: makeSeason({ id: 1, status: 'ONGOING' }), canBuild: false },
  decorators: [
    (Story) => (
      <SignedInAs>
        <div className="max-w-[44rem] p-4">
          <Story />
        </div>
      </SignedInAs>
    ),
  ],
} satisfies Meta<typeof SeasonLeaderboard>;

export default meta;
type Story = StoryObj<typeof meta>;

const inClient = (client: QueryClient): NonNullable<Story['decorators']> => [
  (Story) => (
    <QueryClientProvider client={client}>
      <Story />
    </QueryClientProvider>
  ),
];

/** An ongoing season: when it was built, the 24-hour note, the arrow is the move since the last build. */
export const Ongoing: Story = { decorators: inClient(seeded(LADDER)) };
/** An owner or admin sees Build now (the season's own cooldown). */
export const OngoingOwner: Story = {
  args: { canBuild: true },
  decorators: inClient(seeded(LADDER)),
};
/** A finalised season that started from the group's ranks: the final board, "Started: #N" and the move since the start (no arrow where there was no initial rank). */
export const FinalisedFromGroupRanks: Story = {
  args: {
    season: makeSeason({
      id: 1,
      status: 'FINALISED',
      inheritRanks: true,
      finalisedAt: '2026-12-01T00:00:00Z',
    }),
  },
  decorators: inClient(seeded(FINAL)),
};
export const FinalisedFromGroupRanksPhone: Story = {
  ...FinalisedFromGroupRanks,
  decorators: [
    (Story) => (
      <QueryClientProvider client={seeded(FINAL)}>
        <div className="max-w-[20rem]">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
};
/** A finalised season that did not start from the group's ranks: no Started column, and the note says why. */
export const FinalisedWithoutGroupRanks: Story = {
  args: {
    season: makeSeason({
      id: 1,
      status: 'FINALISED',
      inheritRanks: false,
      finalisedAt: '2026-12-01T00:00:00Z',
    }),
  },
  decorators: inClient(seeded(FINAL)),
};
/** Nothing counted yet: an empty answer with a null `rankedAt`, not an error. */
export const NothingCounted: Story = {
  decorators: inClient(seeded(board([], { rankedAt: null, sort: [], total: 0 }))),
};
export const NotStarted: Story = {
  args: { season: makeSeason({ id: 1, status: 'SCHEDULED' }) },
  decorators: inClient(seeded(LADDER)),
};
