import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type {
  HeadToHeadOpponentsResponse,
  HeadToHeadPairsResponse,
} from '@/shared/types/headToHead';
import { entry } from '../groupStatisticsTestData';
import { groupStatisticsKeys } from '../groupStatisticsKeys';
import { opponent, opponentsPage, pair, pairsPage, TWELVE_OPPONENTS } from '../headToHeadTestData';
import { MemberHeadToHead } from './MemberHeadToHead';

const PARTNERS = [entry('p1', 'Linh Tran', 5), entry('p2', 'Minh Khoa', 3)];

const PAIRS_OF_LINH = pairsPage([
  pair('a', 'Minh Khoa', 'b', 'An Pham', 3, 2),
  pair('c', 'Hoa Vu', 'd', 'Tuan Do', 2, 1),
  pair('e', 'Quang Ngo', 'f', 'Phuc Le', 1, 2),
  pair('g', 'Nam Bui', 'h', 'Khanh Ta', 2, 0),
]);

interface Seed {
  opponents?: HeadToHeadOpponentsResponse;
  pairs?: HeadToHeadPairsResponse;
  seasonId?: number;
  /** `loading` never answers, `error` refuses: for the states a cached answer cannot show. */
  mode?: 'loading' | 'error';
}

/** A query client with the head-to-head already in the cache (an infinite query's shape: pages and their params). */
function seeded({ opponents, pairs, seasonId, mode }: Seed) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const key = groupStatisticsKeys.h2hOpponents(7, 'u1', seasonId);
  if (mode === 'loading') {
    client.setQueryDefaults(key, { queryFn: () => new Promise(() => {}) });
  } else if (mode === 'error') {
    client.setQueryDefaults(key, { queryFn: () => Promise.reject(new Error('boom')) });
  } else if (opponents !== undefined) {
    client.setQueryData(key, { pages: [opponents], pageParams: [0] });
  }
  for (const partnerId of ['p1', 'p2']) {
    client.setQueryData(groupStatisticsKeys.h2hPairs(7, 'u1', partnerId, seasonId), {
      pages: [pairs ?? PAIRS_OF_LINH],
      pageParams: [0],
    });
  }
  return client;
}

const meta = {
  title: 'Groups/Statistics/MemberHeadToHead',
  component: MemberHeadToHead,
  args: { groupId: 7, userId: 'u1', memberName: 'Bao Nguyen', partners: PARTNERS },
} satisfies Meta<typeof MemberHeadToHead>;

export default meta;
type Story = StoryObj<typeof meta>;

function frame(seed: Seed): NonNullable<Story['decorators']> {
  return [
    (Story) => (
      <QueryClientProvider client={seeded(seed)}>
        <div className="max-w-[44rem] p-4">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ];
}

/** Badminton, all time: the tiles, twelve opponents (ten shown), and "With a partner" with its summary and the opposing pairs. */
export const AllTime: Story = { decorators: frame({ opponents: opponentsPage(TWELVE_OPPONENTS) }) };

/** Opened from a season's statistics: the chip names the season and every number is the season's. */
export const Season: Story = {
  args: { seasonId: 5, seasonName: 'December league' },
  decorators: frame({ opponents: opponentsPage(TWELVE_OPPONENTS), seasonId: 5 }),
};

/** Football: a sport with no partners has no "With a partner" part. */
export const NoPartnerPart: Story = {
  args: { partners: [] },
  decorators: frame({ opponents: opponentsPage(TWELVE_OPPONENTS) }),
};

/** A sport that keeps draws: the legend names them and each result carries "· 1 D". */
export const WithDraws: Story = {
  decorators: frame({
    opponents: opponentsPage([
      opponent('o1', 'Linh Tran', 4, 1, 2),
      opponent('o2', 'Minh Khoa', 2, 2, 1),
    ]),
    pairs: pairsPage([pair('a', 'Minh Khoa', 'b', 'An Pham', 2, 1, 1)]),
  }),
};

/** A player who has never lost: the second tile says so instead of naming someone. */
export const NeverLost: Story = {
  decorators: frame({
    opponents: opponentsPage([
      opponent('o1', 'Linh Tran', 4, 0),
      opponent('o2', 'Minh Khoa', 2, 0),
    ]),
  }),
};

/** The member's row is at its 1,000-pair limit: the pairs list warns that older games may be missing. */
export const PairsAtTheCap: Story = {
  decorators: frame({
    opponents: opponentsPage(TWELVE_OPPONENTS),
    pairs: { ...PAIRS_OF_LINH, capped: true },
  }),
};

/** Nothing counted for this member (or the sport's statistics are off): an empty state, not an error. */
export const NoGames: Story = { decorators: frame({ opponents: opponentsPage([]) }) };

/** The first page has not answered yet. */
export const Loading: Story = { decorators: frame({ mode: 'loading' }) };

/** The first page failed: its own line and a retry. */
export const ErrorState: Story = { decorators: frame({ mode: 'error' }) };
