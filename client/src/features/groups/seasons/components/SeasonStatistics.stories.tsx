import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { groupStatisticsKeys } from '@/features/groups/statistics/groupStatisticsKeys';
import type { GroupStatisticsResponse } from '@/shared/types/groupStatistics';
import { makeSeason } from '../seasonTestData';
import { SeasonStatistics } from './SeasonStatistics';

const player = (id: string, fullName: string) => ({ id, fullName, avatarUrl: null });
const answer = (rows: Array<[string, string]>): GroupStatisticsResponse => ({
  sportId: 1,
  columns: ['games', 'wins', 'losses', 'winRate'],
  members: {
    content: rows.map(([id, name]) => ({
      member: player(id, name),
      values: { games: 8, wins: 5, losses: 3, winRate: 0.625 },
    })),
    totalElements: rows.length,
    totalPages: 1,
    number: 0,
    size: 20,
    last: true,
  },
  asOf: rows.length === 0 ? null : '2026-11-24T05:31:00Z',
});

function seeded(data: GroupStatisticsResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(groupStatisticsKeys.members(7, 1), { pages: [data], pageParams: [0] });
  return client;
}

const MEMBERS = answer([
  ['u1', 'Linh Tran'],
  ['u2', 'Bao Nguyen'],
  ['u3', 'Minh Khoa'],
]);

const meta = {
  title: 'Groups/Seasons/SeasonStatistics',
  component: SeasonStatistics,
  args: { groupId: 7, season: makeSeason({ id: 1, status: 'ONGOING' }) },
} satisfies Meta<typeof SeasonStatistics>;

export default meta;
type Story = StoryObj<typeof meta>;

const inClient = (client: QueryClient): NonNullable<Story['decorators']> => [
  (Story) => (
    <QueryClientProvider client={client}>
      <div className="max-w-[44rem] p-4">
        <Story />
      </div>
    </QueryClientProvider>
  ),
];

/** The season's members with a counted game, under the 24-hour note. */
export const Ongoing: Story = { decorators: inClient(seeded(MEMBERS)) };
/** Finalised: the numbers are frozen, so no 24-hour note. */
export const Finalised: Story = {
  args: { season: makeSeason({ id: 1, status: 'FINALISED' }) },
  decorators: inClient(seeded(MEMBERS)),
};
export const NothingCounted: Story = { decorators: inClient(seeded(answer([]))) };
export const NotStarted: Story = {
  args: { season: makeSeason({ id: 1, status: 'SCHEDULED' }) },
  decorators: inClient(seeded(MEMBERS)),
};
