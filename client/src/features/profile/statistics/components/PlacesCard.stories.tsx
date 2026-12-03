import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { countriesQueryKey } from '@/shared/hooks/useCountries';
import { regionsQueryKey } from '@/shared/hooks/useRegions';
import { PlacesCard } from './PlacesCard';

function seededClient() {
  const client = new QueryClient();
  client.setQueryData(countriesQueryKey, [
    { id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' },
  ]);
  client.setQueryData(regionsQueryKey(1), [
    { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' },
  ]);
  return client;
}

const meta = {
  title: 'Profile/Statistics/PlacesCard',
  component: PlacesCard,
  args: {
    scopes: [
      { scope: 'REGION', countryId: 1, regionId: 101, values: { games: 8 } },
      { scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 12 } },
    ],
    onOpenBoard: () => {},
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={seededClient()}>
        <div className="max-w-[26rem] p-4">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof PlacesCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The region then the country, each with its game count and a "View board" button that opens the place's leaderboard (CLIENT-SESSION-42). */
export const Filled: Story = {};
export const OneGame: Story = {
  args: { scopes: [{ scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 1 } }] },
};
