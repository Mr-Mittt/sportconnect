import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { COLUMNS, game, group, player, split, stats } from '../statisticsTestData';
import { StatisticsTab } from './StatisticsTab';

const activeSport = vi.hoisted(() => ({
  value: 'badminton' as string | undefined,
  loading: false,
}));
vi.mock('../../useProfileActiveSport', () => ({
  useProfileActiveSport: () => ({ activeSport: activeSport.value, isLoading: activeSport.loading }),
}));
vi.mock('@/features/feed/sportIdMap', () => ({
  sportIdForKey: (key: string) => (key === 'badminton' ? 1 : 3),
  sportKeyForId: () => undefined,
}));

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function route(statsBody: unknown, gamesBody: unknown = { games: [], nextCursor: null }) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/stats/me') {
      if (statsBody instanceof Error) throw statsBody;
      return ok(statsBody);
    }
    if (url === '/stats/me/games') return ok(gamesBody);
    return ok([]); // reference data
  });
}

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StatisticsTab />
    </QueryClientProvider>,
  );
}

describe('StatisticsTab', () => {
  beforeEach(() => {
    activeSport.value = 'badminton';
    activeSport.loading = false;
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the totals (all, ranking, normal), the lag note, the update time, the partners and the history', async () => {
    route(stats(), { games: [game(9)], nextCursor: null });
    renderTab();
    const totals = await screen.findByRole('table', { name: 'Totals' });
    expect(
      within(totals)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Stat', 'All', 'Ranking', 'Normal']);
    const wins = within(totals).getByText('Won').closest('tr') as HTMLElement;
    expect(
      within(wins)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['4', '1', '3']);
    expect(screen.getByTestId('stats-lag-hint')).toBeInTheDocument();
    expect(screen.getByText(/^Updated /)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Partners' })).toHaveTextContent('2 of 2');
    expect(await screen.findByText('Game 9')).toBeInTheDocument();
  });

  it('a partner row is its name only, with no "Partner" tag under it, and its stats are one line of Label: value pairs', async () => {
    route(stats());
    renderTab();
    const partners = await screen.findByRole('region', { name: 'Partners' });
    const cards = within(within(partners).getByTestId('stats-cards'));
    expect(cards.queryByText('Partner')).toBeNull();
    const [first] = cards.getAllByRole('listitem');
    expect(first).toHaveTextContent('LTLinh TranGames:5Won:3Lost:2');
  });

  it('highlights the signed-in player in the games history', async () => {
    useAuthStore.setState({
      user: {
        id: 'me',
        email: 'a@b.c',
        firstName: 'Jordan',
        lastName: 'Lee',
        username: 'jl',
        phoneNumber: null,
        avatarUrl: null,
        roles: ['ROLE_USER'],
      },
    });
    route(stats(), { games: [game(9)], nextCursor: null });
    renderTab();
    const teams = await screen.findByTestId('stats-game-teams');
    expect(Array.from(teams.querySelectorAll('[data-me]')).map((el) => el.textContent)).toEqual([
      'Jordan Lee',
    ]);
    useAuthStore.setState({ user: null });
  });

  it('shows Pairs for a sport grouped by team', async () => {
    const pair = {
      players: [player('me', 'Me'), player('x', 'Xan')],
      values: split({ games: 4, wins: 2, losses: 2, winRate: 0.5, scoreDiff: 1, sessions: 3 }),
    };
    route(stats({ partners: [], partnersTotal: 0, pairs: [pair], pairsTotal: 1 }));
    renderTab();
    expect(await screen.findByRole('region', { name: 'Pairs' })).toHaveTextContent('Me & Xan');
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
  });

  it('a pair or partner table never shows Sessions, while the totals do', async () => {
    route(stats());
    renderTab();
    const totals = await screen.findByRole('table', { name: 'Totals' });
    expect(within(totals).getByText('Sessions')).toBeInTheDocument();
    const partners = screen.getByRole('region', { name: 'Partners' });
    expect(within(partners).queryAllByText('Sessions')).toHaveLength(0);
  });

  it('a player with no counted game sees the note, the empty message and dashes, not zeros', async () => {
    const empty = split({}, {}, {});
    route(stats({ asOf: null, totals: empty, partners: [], partnersTotal: 0 }));
    renderTab();
    expect(await screen.findByText('No counted game yet.')).toBeInTheDocument();
    expect(screen.getByTestId('stats-lag-hint')).toBeInTheDocument();
    const totals = screen.getByRole('table', { name: 'Totals' });
    expect(within(totals).getAllByLabelText('No value').length).toBe(COLUMNS.length * 3);
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
    expect(screen.queryByText(/^Updated /)).toBeNull();
  });

  it('a sport with statistics off says so, shows no numbers, and still lists the history', async () => {
    route(stats({ columns: [], asOf: null, partners: [], partnersTotal: 0 }), {
      games: [game(9)],
      nextCursor: null,
    });
    renderTab();
    expect(await screen.findByText('Statistics are not shown for this sport.')).toBeInTheDocument();
    expect(screen.getByText('Your games are still listed below.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Totals' })).toBeNull();
    expect(await screen.findByText('Game 9')).toBeInTheDocument();
  });

  it('with statistics off shows no places and no partners even if the answer carried some (nothing is shown while the switch is off)', async () => {
    route(
      stats({
        columns: [],
        asOf: null,
        scopes: [{ scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 3 } }],
      }),
    );
    renderTab();
    expect(await screen.findByText('Statistics are not shown for this sport.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Ranking games by place' })).toBeNull();
  });

  it('a player with no counted game sees no places or partners either', async () => {
    route(
      stats({
        asOf: null,
        scopes: [{ scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 3 } }],
      }),
    );
    renderTab();
    expect(await screen.findByText('No counted game yet.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Ranking games by place' })).toBeNull();
  });

  it('shows the load error with its retry, and the history still loads', async () => {
    const get = route(new Error('boom'), { games: [game(9)], nextCursor: null });
    renderTab();
    expect(await screen.findByText('Could not load your statistics.')).toBeInTheDocument();
    expect(await screen.findByText('Game 9')).toBeInTheDocument();
    get.mockClear();
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Try again' })[0]);
    await waitFor(() => expect(get).toHaveBeenCalledWith('/stats/me', expect.anything()));
  });

  it('loads the next page of partners and of games from their Load more buttons', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
        if (url === '/stats/me') {
          const page = Number(config?.params?.page ?? 0);
          return ok(
            stats({
              partners: page === 0 ? [group('a', 'Ann', 5, 3)] : [group('b', 'Bea', 4, 2)],
              partnersTotal: 2,
            }),
          );
        }
        if (url === '/stats/me/games') {
          return ok(
            config?.params?.cursor === undefined
              ? { games: [game(9)], nextCursor: 9 }
              : { games: [game(8)], nextCursor: null },
          );
        }
        return ok([]);
      });
    renderTab();
    const partners = await screen.findByRole('region', { name: 'Partners' });
    await userEvent.setup().click(within(partners).getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(partners).toHaveTextContent('2 of 2'));
    const history = screen.getByRole('region', { name: 'My games' });
    await userEvent
      .setup()
      .click(await within(history).findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Game 8')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/stats/me/games', {
      params: { sportId: 1, size: 20, cursor: 9 },
    });
  });

  it('asks for the active sport only, and says to add a sport when there is none', async () => {
    const get = route(stats());
    activeSport.value = undefined;
    renderTab();
    expect(screen.getByText('Add a sport above to see its statistics.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('follows the Profile sport pill: another sport asks for its own numbers', async () => {
    const get = route(stats());
    activeSport.value = 'pickleball';
    renderTab();
    await screen.findByRole('region', { name: 'My games' });
    expect(get).toHaveBeenCalledWith('/stats/me', { params: { sportId: 3, page: 0, size: 20 } });
  });
});
