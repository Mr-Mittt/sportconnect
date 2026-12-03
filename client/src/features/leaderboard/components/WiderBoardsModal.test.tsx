import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { board, PAIRS_SCHEMA } from '../leaderboardTestData';
import { WiderBoardsModal } from './WiderBoardsModal';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function route(
  profile: { countryId: number | null; regionId: number | null },
  boards: Record<string, unknown> = {},
  schema: unknown = null,
) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/users/me') return ok({ id: 'me', ...profile });
    if (url === '/sports/1/result-schema') return ok(schema);
    if (url === '/reference/countries')
      return ok([{ id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' }]);
    if (url === '/reference/countries/1/regions')
      return ok([{ id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' }]);
    if (url in boards) return ok(boards[url]);
    if (url.startsWith('/leaderboards/')) return ok(board());
    throw new Error('unexpected ' + url);
  });
}

function renderModal(props: Partial<React.ComponentProps<typeof WiderBoardsModal>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <WiderBoardsModal isOpen onClose={onClose} sportId={1} {...props} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe('WiderBoardsModal', () => {
  beforeEach(() => useAuthStore.setState({ user: { id: 'me' } as never }));
  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null });
  });

  it('opens on my region (the region board of my profile) with the place in the header', async () => {
    const get = route({ countryId: 1, regionId: 101 });
    renderModal();
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      '/leaderboards/regions/101',
      expect.objectContaining({ params: expect.objectContaining({ sportId: 1 }) }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('wider-boards')).toHaveTextContent('Vietnam, Hanoi'),
    );
    expect(screen.getByRole('button', { name: 'My region' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByTestId('no-region')).toBeNull();
  });

  it('My country switches to the country board', async () => {
    const get = route({ countryId: 1, regionId: 101 });
    renderModal();
    await screen.findByTestId('leaderboard-board');
    await userEvent.setup().click(screen.getByRole('button', { name: 'My country' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/leaderboards/countries/1', expect.anything()),
    );
    expect(screen.getByRole('button', { name: 'My country' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('a caller with no region sees the country board, no My region pill and a line asking to add the region', async () => {
    const get = route({ countryId: 1, regionId: null });
    renderModal();
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/leaderboards/countries/1', expect.anything());
    expect(screen.queryByRole('button', { name: 'My region' })).toBeNull();
    expect(screen.getByTestId('no-region')).toHaveTextContent('Add your region in your profile');
  });

  it('a caller with no country is asked to add one and nothing is requested', async () => {
    const get = route({ countryId: null, regionId: null });
    renderModal();
    expect(await screen.findByText(/Add your country in your profile/)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith(
      expect.stringContaining('/leaderboards/'),
      expect.anything(),
    );
  });

  it('opened for a specific place it shows that place only, with no scope pills and no profile needed', async () => {
    const get = route({ countryId: null, regionId: null });
    renderModal({ place: { countryId: 1, regionId: 101 } });
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/leaderboards/regions/101', expect.anything());
    expect(screen.queryByTestId('scope-pills')).toBeNull();
    expect(screen.queryByTestId('no-region')).toBeNull();
  });

  it('a place for a whole country (no region) reads the country board', async () => {
    const get = route({ countryId: null, regionId: null });
    renderModal({ place: { countryId: 1, regionId: null } });
    await screen.findByTestId('leaderboard-board');
    expect(get).toHaveBeenCalledWith('/leaderboards/countries/1', expect.anything());
  });

  it('a board never built says "No board for this place yet."', async () => {
    route(
      { countryId: 1, regionId: 101 },
      { '/leaderboards/regions/101': board([], { sort: [], rankedAt: null }) },
    );
    renderModal();
    expect(await screen.findByText('No board for this place yet.')).toBeInTheDocument();
  });

  it('has no Build now (these boards are built every night) and says so', async () => {
    route({ countryId: 1, regionId: 101 });
    renderModal();
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByRole('button', { name: 'Build now' })).toBeNull();
    expect(
      within(screen.getByTestId('wider-boards')).getByText('These boards are built every night.'),
    ).toBeInTheDocument();
  });

  it('asks for nothing while closed', () => {
    const get = route({ countryId: 1, regionId: 101 });
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <WiderBoardsModal isOpen={false} onClose={() => {}} sportId={1} />
      </QueryClientProvider>,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('CLIENT-SESSION-71: a sport whose schema says PARTNER opens on Pairs', async () => {
    const get = route({ countryId: 1, regionId: 101 }, {}, PAIRS_SCHEMA);
    renderModal();
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'true');
    expect(get).toHaveBeenCalledWith(
      '/leaderboards/regions/101',
      expect.objectContaining({ params: expect.objectContaining({ kind: 'PARTNER' }) }),
    );
  });
});
