import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GroupFundPaymentInfo } from '../types';
import { FundPaymentCard } from './FundPaymentCard';

const info: GroupFundPaymentInfo = {
  bankName: 'Vietcombank',
  accountNumber: '0123 456 789',
  accountHolder: 'CHEN ALEX',
  note: 'Write your name and "Friday" in the message.\nThanks!',
  qrUrl: null,
  updatedById: 't1',
  updatedByName: 'Tina Tran',
  updatedAt: '2026-12-20T09:30:00Z',
};

const meta = {
  title: 'Groups/Fund/FundPaymentCard',
  component: FundPaymentCard,
  args: { info, isTreasurer: false, treasurerId: 't1', onEdit: () => undefined },
} satisfies Meta<typeof FundPaymentCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Member: Story = {};
export const Treasurer: Story = { args: { isTreasurer: true } };
export const SetByPreviousTreasurer: Story = { args: { treasurerId: 't2' } };
export const NothingSetForTreasurer: Story = { args: { info: null, isTreasurer: true } };
export const NothingSetForMember: Story = { args: { info: null } };
