import type { Meta, StoryObj } from '@storybook/react-vite';
import { fundTask } from '../fundTestData';
import { FundTaskRow } from './FundTaskRow';

const meta = {
  title: 'Groups/Fund/FundTaskRow',
  component: FundTaskRow,
  args: { task: fundTask(), side: 'assignee', onAction: () => {} },
  decorators: [
    (Story) => (
      <ul className="w-96">
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof FundTaskRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The member answers a fresh InFlow: no response line, a check and a cross. */
export const FreshInflowForTheMember: Story = {
  args: { task: fundTask({ actions: ['DONE', 'DECLINE'] }) },
};
/** The Treasurer sees the member's answer and judges it. */
export const InflowDoneForTheTreasurer: Story = {
  args: {
    side: 'author',
    task: fundTask({
      status: 'DONE',
      assigneeAction: 'DONE',
      assigneeComment: 'paid cash',
      actions: ['VERIFY', 'REJECT', 'EDIT'],
    }),
  },
};
export const InflowDeclinedForTheTreasurer: Story = {
  args: {
    side: 'author',
    task: fundTask({
      status: 'DECLINED',
      assigneeAction: 'DECLINED',
      assigneeComment: 'I left the group soon',
      actions: ['VERIFY', 'REJECT', 'EDIT'],
    }),
  },
};
/** A rejected InFlow is open again: the member sees why. */
export const InflowReopened: Story = {
  args: {
    task: fundTask({
      assigneeAction: 'DONE',
      authorAction: 'REJECTED',
      authorComment: 'not in the account yet',
      actions: ['DONE', 'DECLINE'],
    }),
  },
};
export const RequestFresh: Story = {
  args: {
    side: 'author',
    task: fundTask({
      kind: 'OUT',
      authorId: 'user-me',
      authorName: 'Me Myself',
      assigneeName: 'Tina Tran',
      actions: ['CANCEL', 'REMIND', 'EDIT'],
    }),
  },
};
export const RequestReopenedForTheTreasurer: Story = {
  args: {
    task: fundTask({
      kind: 'OUT',
      authorName: 'Me Myself',
      assigneeAction: 'DECLINED',
      authorAction: 'REJECTED',
      authorComment: 'still need them',
      actions: ['DONE', 'DECLINE'],
    }),
  },
};
export const ContributionForTheTreasurer: Story = {
  args: {
    task: fundTask({
      kind: 'CONTRIBUTION',
      status: 'DONE',
      authorName: 'Me Myself',
      message: 'cash at the court',
      actions: ['VERIFY', 'DECLINE'],
    }),
  },
};
export const ContributionDeclinedForTheMember: Story = {
  args: {
    side: 'author',
    task: fundTask({
      kind: 'CONTRIBUTION',
      status: 'DECLINED',
      assigneeAction: 'DECLINED',
      assigneeComment: 'nothing arrived',
      assigneeName: 'Tina Tran',
      actions: ['VERIFY', 'REJECT'],
    }),
  },
};
export const WaitingOnTheOtherPerson: Story = {
  args: { task: fundTask({ status: 'DONE', assigneeAction: 'DONE', actions: ['REMIND'] }) },
};
export const Settled: Story = {
  args: { task: fundTask({ status: 'VERIFIED', assigneeAction: 'DONE', actions: [] }) },
};
