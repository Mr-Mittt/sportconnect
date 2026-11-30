import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GroupMemberStatisticsResponse } from '@/shared/types/groupStatistics';
import { groupStatisticsKeys } from '../groupStatisticsKeys';
import { entry, memberStats } from '../groupStatisticsTestData';
import { MemberDetail } from './MemberDetail';

/** A query client with the member's detail already in the cache (an infinite query's shape: pages and their params). */
function seeded(page: GroupMemberStatisticsResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(groupStatisticsKeys.member(7, 'u1'), { pages: [page], pageParams: [0] });
  return client;
}

const meta = {
  title: 'Groups/Statistics/MemberDetail',
  component: MemberDetail,
  args: { groupId: 7, userId: 'u1', onBack: () => {} },
} satisfies Meta<typeof MemberDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

function frame(page: GroupMemberStatisticsResponse): NonNullable<Story['decorators']> {
  return [
    (Story) => (
      <QueryClientProvider client={seeded(page)}>
        <div className="max-w-[44rem] p-4">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ];
}

/** Badminton: the member's totals and their partners. */
export const Partners: Story = { decorators: frame(memberStats()) };

/** Football: a team's players, the member included. */
export const Pairs: Story = {
  decorators: frame(
    memberStats({
      partners: [],
      partnersTotal: 0,
      pairs: [entry('x', 'Linh Tran', 5)],
      pairsTotal: 1,
    }),
  ),
};

/** A member with no counted game: dashes and a note, no partners. */
export const NoCountedGame: Story = {
  decorators: frame(memberStats({ totals: {}, partners: [], partnersTotal: 0, asOf: null })),
};

/** A member who left the group or was deactivated is still shown (the group's history); the lookup may not know the name. */
export const FormerMember: Story = {
  decorators: frame(memberStats({ member: { id: 'u1', fullName: null, avatarUrl: null } })),
};
