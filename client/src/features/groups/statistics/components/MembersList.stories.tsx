import type { Meta, StoryObj } from '@storybook/react-vite';
import { GROUP_COLUMNS, member } from '../groupStatisticsTestData';
import { MembersList } from './MembersList';

const meta = {
  title: 'Groups/Statistics/MembersList',
  component: MembersList,
  args: {
    columns: GROUP_COLUMNS,
    rows: [
      member('u1', 'Bao Nguyen', 8, 4),
      member('u2', 'Linh Tran', 7, 5),
      member('u3', 'Minh Khoa', 6, 2),
      member('u4', 'An Pham', 1, 0),
    ],
    total: 24,
    hasNextPage: true,
    isFetchingNextPage: false,
    isPageError: false,
    onLoadMore: () => {},
    onOpenMember: () => {},
  },
  decorators: [
    (Story) => (
      <div className="max-w-[44rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MembersList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A card per member (the name, a chevron, one line of Label: value pairs); a table from 640px of its own width. */
export const Filled: Story = {};
export const PhoneCards: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[20rem] p-4">
        <Story />
      </div>
    ),
  ],
};
export const LastPage: Story = { args: { hasNextPage: false, total: 4 } };
export const LoadingMore: Story = { args: { isFetchingNextPage: true } };
export const LoadMoreFailed: Story = { args: { isPageError: true } };
