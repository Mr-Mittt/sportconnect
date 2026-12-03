import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { leaderboardKeys } from '../leaderboardKeys';
import { BuildNowButton } from './BuildNowButton';

function withCooldown(minutes: number | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (minutes !== null)
    client.setQueryData(leaderboardKeys.cooldown(7), Date.now() + minutes * 60_000);
  return client;
}

const meta = {
  title: 'Leaderboard/BuildNowButton',
  component: BuildNowButton,
  args: { groupId: 7 },
} satisfies Meta<typeof BuildNowButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (minutes: number | null): NonNullable<Story['decorators']> => [
  (Story) => (
    <QueryClientProvider client={withCooldown(minutes)}>
      <div className="flex justify-end p-4">
        <Story />
      </div>
    </QueryClientProvider>
  ),
];

export const Ready: Story = { decorators: frame(null) };
/** After a build or a 429: disabled with "Available again in 38 min" counting down. */
export const Cooldown: Story = { decorators: frame(38) };
