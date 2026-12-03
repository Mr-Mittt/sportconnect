import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { board } from '../leaderboardTestData';
import { RailLeaderboard } from './RailLeaderboard';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function route(profile: { countryId: number | null; regionId: number | null }) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/users/me') return ok({ id: 'me', ...profile });
    if (url === '/sports')
      return ok([{ id: 1, name: 'Badminton', iconUrl: null, statisticsEnabled: true }]);
    if (url === '/reference/countries')
      return ok([{ id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' }]);
    if (url === '/reference/countries/1/regions')
      return ok([{ id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' }]);
    if (url === '/sessions/group/7/leaderboard') return ok(board());
    if (url.startsWith('/leaderboards/')) return ok(board());
    throw new Error('unexpected ' + url);
  });
}

function renderRail(props: React.ComponentProps<typeof RailLeaderboard>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RailLeaderboard {...props} />
    </QueryClientProvider>,
  );
}

describe('RailLeaderboard', () => {
  beforeEach(() => useAuthStore.setState({ user: { id: 'me' } as never }));
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null });
  });

  it('inside a group: the group board, named in the subtitle, and See all goes to the group board', async () => {
    route({ countryId: 1, regionId: 101 });
    const onOpenGroupBoard = vi.fn();
    renderRail({ groupId: 7, groupName: 'Sunday Smashers', sportId: 1, onOpenGroupBoard });
    expect(await screen.findAllByTestId('rail-row')).toHaveLength(3);
    expect(screen.getByTestId('rail-subtitle')).toHaveTextContent('Sunday Smashers · Group board');
    await userEvent.setup().click(screen.getByRole('button', { name: 'See all' }));
    expect(onOpenGroupBoard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("outside a group: the sport's region board with the sport and place in the subtitle; See all opens the wider boards in place", async () => {
    const get = route({ countryId: 1, regionId: 101 });
    renderRail({ sportId: 1 });
    expect(await screen.findAllByTestId('rail-row')).toHaveLength(3);
    await waitFor(() =>
      expect(screen.getByTestId('rail-subtitle')).toHaveTextContent(
        'Badminton · Vietnam, Hanoi · Region board',
      ),
    );
    expect(get).toHaveBeenCalledWith('/leaderboards/regions/101', expect.anything());
    await userEvent.setup().click(screen.getByRole('button', { name: 'See all' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(await screen.findByTestId('wider-boards')).toBeInTheDocument();
  });

  it('with no region it is the country board', async () => {
    const get = route({ countryId: 1, regionId: null });
    renderRail({ sportId: 1 });
    expect(await screen.findAllByTestId('rail-row')).toHaveLength(3);
    expect(get).toHaveBeenCalledWith('/leaderboards/countries/1', expect.anything());
    await waitFor(() =>
      expect(screen.getByTestId('rail-subtitle')).toHaveTextContent('Country board'),
    );
  });

  it('a caller with no sport sees the card with its line and no See all', () => {
    route({ countryId: 1, regionId: 101 });
    renderRail({});
    expect(screen.getByText('Add a sport to see its leaderboard.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
  });
});
