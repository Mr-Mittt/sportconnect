import type { Meta, StoryObj } from '@storybook/react-vite';
import { FUND_TEST_MEMBERS } from '../fundTestData';
import { CreateInflowDialog } from './CreateInflowDialog';
import { FundAmountDialog } from './FundAmountDialog';
import { FundStepDialog } from './FundStepDialog';

const meta = { title: 'Groups/Fund/Dialogs', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const CreateInflow: Story = {
  render: () => (
    <CreateInflowDialog
      isOpen
      members={FUND_TEST_MEMBERS}
      isMembersLoading={false}
      currentUserId="user-me"
      isPending={false}
      onSubmit={() => {}}
      onClose={() => {}}
    />
  ),
};
export const MakeARequest: Story = {
  render: () => (
    <FundAmountDialog
      isOpen
      title="Make a request"
      hint="Ask the fund for money. The Treasurer will answer."
      submitLabel="Send request"
      isPending={false}
      onSubmit={() => {}}
      onClose={() => {}}
    />
  ),
};
export const RecordExpenseWithAFailure: Story = {
  render: () => (
    <FundAmountDialog
      isOpen
      title="Record expense"
      submitLabel="Record"
      messageRequired
      isPending={false}
      errorText="Say what the money was for."
      onSubmit={() => {}}
      onClose={() => {}}
    />
  ),
};
export const ConfirmAVerdict: Story = {
  render: () => (
    <FundStepDialog
      isOpen
      title="Not completed"
      body="Confirm it is NOT completed?"
      confirmLabel="Confirm"
      tone="danger"
      withComment
      isPending={false}
      onConfirm={() => {}}
      onClose={() => {}}
    />
  ),
};
