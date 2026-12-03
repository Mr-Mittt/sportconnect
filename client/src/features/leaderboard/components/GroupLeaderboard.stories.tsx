import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useAuthStore } from '@/app/authStore';
import type { LeaderboardResponse } from '@/shared/types/leaderboard';
import { leaderboardKeys } from '../leaderboardKeys';
import { board, entry, TIED_ENTRIES } from '../leaderboardTestData';
import { GroupLeaderboard } from './GroupLeaderboard';

function seeded(single: LeaderboardResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(leaderboardKeys.board({ type: 'group', groupId: 7 }, 'SINGLE'), {
    pages: [single],
    pageParams: [null],
  });
  return client;
}

function SignedInAs({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    useAuthStore.setState({ user: { id: 'u2' } as never });
    return () => useAuthStore.setState({ user: null });
  }, []);
  return <>{children}</>;
}

const meta = {
  title: 'Leaderboard/GroupLeaderboard',
  component: GroupLeaderboard,
  args: { groupId: 7, sportId: 1, canBuild: false, groupOff: false },
} satisfies Meta<typeof GroupLeaderboard>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (data: LeaderboardResponse): NonNullable<Story['decorators']> => [
  (Story) => (
    <QueryClientProvider client={seeded(data)}>
      <SignedInAs>
        <div className="max-w-[44rem] rounded-xl border-hairline border-border bg-surface-2 p-3.5">
          <Story />
        </div>
      </SignedInAs>
    </QueryClientProvider>
  ),
];

export const Member: Story = { decorators: frame(board()) };
/** Owner or admin: Build now. */
export const OwnerOrAdmin: Story = { args: { canBuild: true }, decorators: frame(board()) };
/** The group's switch is off: the last board stays, with a note, and no Build now. */
export const GroupStatisticsOff: Story = {
  args: { canBuild: true, groupOff: true },
  decorators: frame(board()),
};
/** Never built: no board yet. */
export const NeverBuilt: Story = {
  decorators: frame(board([], { sort: [], rankedAt: null })),
};
export const OutsideThePage: Story = {
  decorators: frame(
    board(TIED_ENTRIES.slice(0, 2), {
      me: entry(37, 41, [['u2', 'Bao Nguyen']], [4, 12, 0.333]),
      nextCursor: 20,
    }),
  ),
};
