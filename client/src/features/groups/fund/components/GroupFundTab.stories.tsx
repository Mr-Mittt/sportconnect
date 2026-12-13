import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { FUND_TEST_MEMBERS, fundState, fundTask, historyEntry } from '../fundTestData';
import { fundKeys } from '../queryKeys';
import { GroupFundTab } from './GroupFundTab';

/** A client with the two task lists and the history already in its cache, so the tab shows rows without a server. */
function seededClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const pageOf = (content: unknown[]) => ({ pages: [{ content, totalPages: 1, totalElements: content.length, number: 0, size: 20, first: true, last: true, numberOfElements: content.length, empty: content.length === 0 }], pageParams: [0] });
  queryClient.setQueryData(
    fundKeys.taskList(7, 'assignee', 'DONE,OPEN'),
    pageOf([
      fundTask({ id: 1, actions: ['DONE', 'DECLINE'] }),
      fundTask({ id: 2, status: 'OPEN', assigneeAction: 'DONE', authorAction: 'REJECTED', authorComment: 'not in the account yet', actions: ['DONE', 'DECLINE'] }),
    ]),
  );
  queryClient.setQueryData(
    fundKeys.taskList(7, 'author', 'DONE,OPEN'),
    pageOf([
      fundTask({ id: 3, kind: 'OUT', authorId: 'user-me', authorName: 'Me Myself', assigneeName: 'Tina Tran', status: 'DONE', assigneeAction: 'DONE', assigneeComment: 'handed over at the court', actions: ['VERIFY', 'REJECT', 'EDIT'] }),
      fundTask({ id: 4, kind: 'CONTRIBUTION', authorId: 'user-me', authorName: 'Me Myself', assigneeName: 'Tina Tran', status: 'DONE', actions: ['CANCEL', 'REMIND', 'EDIT'] }),
    ]),
  );
  queryClient.setQueryData(fundKeys.history(7), pageOf([historyEntry({ id: 2, kind: 'OUT', amount: 40000, authorName: 'Tina Tran' }), historyEntry({ id: 1 })]));
  return queryClient;
}

const meta = {
  title: 'Groups/Fund/GroupFundTab',
  component: GroupFundTab,
  args: {
    groupId: 7,
    members: FUND_TEST_MEMBERS,
    isMembersLoading: false,
    currentUserId: 'user-me',
    fund: fundState(),
    isLoading: false,
    isError: false,
    onRetry: () => {},
    currentUserRole: 'group_member',
    onOpenSettings: () => {},
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={seededClient()}>
        <div className="w-96">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof GroupFundTab>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {};
export const EnabledYouAreTreasurer: Story = { args: { fund: fundState({ treasurer: true }) } };
export const DisabledForAnAdmin: Story = { args: { fund: fundState({ enabled: false }), currentUserRole: 'group_admin' } };
export const NeverSetUp: Story = { args: { fund: fundState({ setUp: false, enabled: false }), currentUserRole: 'group_owner' } };
export const Loading: Story = { args: { fund: undefined, isLoading: true } };
export const LoadError: Story = { args: { fund: undefined, isError: true } };
