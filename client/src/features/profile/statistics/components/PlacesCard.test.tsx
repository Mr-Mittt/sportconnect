import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { PlacesCard } from './PlacesCard';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function renderCard(scopes: React.ComponentProps<typeof PlacesCard>['scopes']) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PlacesCard scopes={scopes} />
    </QueryClientProvider>,
  );
}

describe('PlacesCard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('resolves the country and region names from the reference data, and counts the games', async () => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/reference/countries')
        return ok([{ id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' }]);
      if (url === '/reference/countries/1/regions')
        return ok([
          { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' },
        ]);
      throw new Error('unexpected ' + url);
    });
    renderCard([
      { scope: 'REGION', countryId: 1, regionId: 101, values: { games: 8 } },
      { scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 1 } },
    ]);
    await waitFor(() =>
      expect(screen.getAllByTestId('place-name')[0]).toHaveTextContent('Vietnam, Hanoi'),
    );
    expect(screen.getAllByTestId('place-name')[1]).toHaveTextContent('Vietnam');
    expect(screen.getByText('8 games')).toBeInTheDocument();
    expect(screen.getByText('1 game')).toBeInTheDocument();
  });

  it('draws a disabled View board link on every row (the boards arrive in CLIENT-SESSION-42)', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok([]));
    renderCard([{ scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 2 } }]);
    const link = await screen.findByRole('button', { name: 'View board' });
    expect(link).toBeDisabled();
    expect(link).toHaveAttribute('title', 'Boards are coming soon.');
  });

  it('draws nothing when the player has no ranking game anywhere', () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok([]));
    renderCard([]);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('leaves out the games count when the sport does not list the games column', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok([]));
    renderCard([{ scope: 'COUNTRY', countryId: 1, regionId: null, values: { wins: 2 } }]);
    await screen.findByRole('button', { name: 'View board' });
    expect(screen.queryByText(/^\d+ games?$/)).toBeNull();
  });
});
