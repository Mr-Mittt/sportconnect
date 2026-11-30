import type { Meta, StoryObj } from '@storybook/react-vite';
import { game } from '../statisticsTestData';
import { GamesHistory } from './GamesHistory';

const meta = {
  title: 'Profile/Statistics/GamesHistory',
  component: GamesHistory,
  args: {
    games: [
      game(5, { outcome: 'WIN', ranking: true }),
      game(4, { outcome: 'LOSS', title: null }),
      game(3, { outcome: 'DRAW' }),
      game(2, { outcome: null }),
    ],
    isLoading: false,
    isError: false,
    hasNextPage: true,
    isFetchingNextPage: false,
    isPageError: false,
    onLoadMore: () => {},
    onRetry: () => {},
    // the signed-in player ('me' in the sample games) is highlighted in every team
    currentUserId: 'me',
  },
  decorators: [
    (Story) => (
      <div className="max-w-[34rem] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GamesHistory>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Won, Lost, Draw (words and icons, colour never the only signal), the Ranking badge, an untitled session, an unreadable record. */
export const Filled: Story = {};
export const LastPage: Story = { args: { hasNextPage: false } };
export const LoadingMore: Story = { args: { isFetchingNextPage: true } };
export const LoadMoreFailed: Story = { args: { isPageError: true } };
export const Empty: Story = { args: { games: [], hasNextPage: false } };
export const Loading: Story = { args: { games: [], isLoading: true, hasNextPage: false } };
export const FirstPageFailed: Story = { args: { games: [], isError: true, hasNextPage: false } };
