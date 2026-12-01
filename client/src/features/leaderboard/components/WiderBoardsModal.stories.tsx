import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useAuthStore } from '@/app/authStore';
import { leaderboardKeys } from '../leaderboardKeys';
import { board, entry, TIED_ENTRIES } from '../leaderboardTestData';
import { WiderBoardsModal } from './WiderBoardsModal';

/** A region board of the sport 1 for region 101, already in the cache (an infinite query's shape). */
function seeded(empty: boolean) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(
    leaderboardKeys.board({ type: 'region', regionId: 101, sportId: 1 }, 'SINGLE'),
    {
      pages: [
        empty
          ? board([], { sort: [], rankedAt: null })
          : board(TIED_ENTRIES, {
              scopeType: 'REGION',
              me: entry(37, 41, [['u2', 'Bao Nguyen']], [4, 12, 0.333]),
            }),
      ],
      pageParams: [null],
    },
  );
  return client;
}

function SignedIn({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    useAuthStore.setState({ user: { id: 'u2' } as never });
    return () => useAuthStore.setState({ user: null });
  }, []);
  return <>{children}</>;
}

const meta = {
  title: 'Leaderboard/WiderBoardsModal',
  component: WiderBoardsModal,
  args: {
    isOpen: true,
    onClose: () => {},
    sportId: 1,
    place: { countryId: 1, regionId: 101 },
  },
} satisfies Meta<typeof WiderBoardsModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened from a place row of the Profile statistics: that place's board, no scope pills. The profile's own region/country pills need the profile request, shown in the Vitest and e2e. */
export const ForAPlace: Story = {
  decorators: [
    (Story) => (
      <QueryClientProvider client={seeded(false)}>
        <SignedIn>
          <Story />
        </SignedIn>
      </QueryClientProvider>
    ),
  ],
};

export const NeverBuilt: Story = {
  decorators: [
    (Story) => (
      <QueryClientProvider client={seeded(true)}>
        <SignedIn>
          <Story />
        </SignedIn>
      </QueryClientProvider>
    ),
  ],
};
