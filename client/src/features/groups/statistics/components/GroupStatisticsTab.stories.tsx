import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GroupStatisticsResponse } from '@/shared/types/groupStatistics';
import { sessionConfigKeys } from '../../sessionConfig/queryKeys';
import { groupStatisticsKeys } from '../groupStatisticsKeys';
import { groupStats } from '../groupStatisticsTestData';
import { GroupStatisticsTab } from './GroupStatisticsTab';

function seeded(statisticsEnabled: boolean | null, stats: GroupStatisticsResponse | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(sessionConfigKeys.settings(7), {
    groupId: 7,
    enabled: false,
    mode: 'WEEKLY',
    cancelledSessions: 0,
    statisticsEnabled,
  });
  if (stats !== null)
    client.setQueryData(groupStatisticsKeys.members(7), { pages: [stats], pageParams: [0] });
  return client;
}

const meta = {
  title: 'Groups/Statistics/GroupStatisticsTab',
  component: GroupStatisticsTab,
  args: { groupId: 7, currentUserRole: 'group_member', onOpenSettings: () => {} },
} satisfies Meta<typeof GroupStatisticsTab>;

export default meta;
type Story = StoryObj<typeof meta>;

function frame(
  enabled: boolean | null,
  stats: GroupStatisticsResponse | null,
): NonNullable<Story['decorators']> {
  return [
    (Story) => (
      <QueryClientProvider client={seeded(enabled, stats)}>
        <div className="max-w-[44rem] p-4">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ];
}

/** On and filled: the 24-hour note and the members list. */
export const Filled: Story = { decorators: frame(true, groupStats()) };

/** On, nothing counted yet. */
export const NothingCountedYet: Story = { decorators: frame(true, groupStats([], { asOf: null })) };

/** Off for the group, seen by an owner or admin: a link to the Settings tab (the switch lives there). */
export const OffForOwner: Story = {
  args: { currentUserRole: 'group_owner' },
  decorators: frame(false, groupStats([], { columns: [], asOf: null })),
};

/** Off for the group, seen by a member: an owner or admin can turn it on. */
export const OffForMember: Story = {
  decorators: frame(false, groupStats([], { columns: [], asOf: null })),
};

/** Off for the group but numbers were already counted: the notice, then the members as before. */
export const OffWithCountedNumbers: Story = { decorators: frame(false, groupStats()) };

/** The group's sport has statistics off (the settings say null): nothing to turn on. */
export const OffForTheSport: Story = { decorators: frame(null, null) };
