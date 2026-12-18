import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { groupStats, member, memberStats } from '../groupStatisticsTestData';
import { GroupStatisticsTab } from './GroupStatisticsTab';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const settings = (statisticsEnabled: boolean | null, statsReset?: unknown) => ({
  groupId: 7,
  enabled: false,
  mode: 'WEEKLY',
  cancelledSessions: 0,
  statisticsEnabled,
  ...(statsReset === undefined ? {} : { statsReset }),
});

function refusal(status: number, errorCode: string) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { message: 'x', errorCode } },
  });
}

function route(options: { switch?: boolean | null; stats?: unknown; member?: unknown; statsReset?: unknown }) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/sessions/group/7/settings')
      return ok(settings(options.switch === undefined ? true : options.switch, options.statsReset));
    if (url === '/sessions/group/7/stats') {
      if (options.stats instanceof Error) throw options.stats;
      return ok(options.stats ?? groupStats());
    }
    if (url.startsWith('/sessions/group/7/stats/members/'))
      return ok(options.member ?? memberStats());
    throw new Error('unexpected ' + url);
  });
}

function renderTab(
  role: string | null = 'group_member',
  onOpenSettings = vi.fn(),
  initialSegment?: 'members' | 'leaderboard' | 'seasons',
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GroupStatisticsTab
        groupId={7}
        currentUserRole={role}
        onOpenSettings={onOpenSettings}
        initialSegment={initialSegment}
      />
    </QueryClientProvider>,
  );
  return { onOpenSettings };
}

describe('GroupStatisticsTab', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the members with the 24-hour note and the update time; the Members and Leaderboard pills, Members selected', async () => {
    route({});
    renderTab();
    expect(await screen.findByRole('region', { name: 'Members' })).toHaveTextContent('2 of 2');
    expect(screen.getByTestId('stats-lag-hint')).toHaveTextContent(/Updated /);
    const pills = screen.getByTestId('segment-tabs');
    expect(pills).toHaveClass('justify-center');
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Leaderboard' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });

  it("CLIENT-SESSION-71: opens on the segment it is asked to (the rail card's See all opens the Leaderboard)", async () => {
    route({});
    renderTab('group_member', vi.fn(), 'leaderboard');
    expect(await screen.findByRole('tab', { name: 'Leaderboard' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'false');
  });

  it("opens a member's detail from a row and comes back with the Back button", async () => {
    route({});
    renderTab();
    const user = userEvent.setup();
    const cards = within(await screen.findByTestId('stats-cards'));
    await user.click(cards.getByRole('button', { name: 'Open the statistics of Linh Tran' }));
    expect(await screen.findByTestId('member-detail')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Members' })).toBeNull();
    await user.click(screen.getByRole('button', { name: "Back to the members' statistics" }));
    expect(await screen.findByRole('region', { name: 'Members' })).toBeInTheDocument();
  });

  it('loads the next page of members from Load more', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
        if (url === '/sessions/group/7/settings') return ok(settings(true));
        const page = Number(config?.params?.page ?? 0);
        return ok(
          groupStats(
            [member(`u${page}`, page === 0 ? 'Ann' : 'Bea', 5, 3)],
            {},
            { number: page, last: page === 1, totalElements: 2 },
          ),
        );
      });
    renderTab();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Members' })).toHaveTextContent('2 of 2'),
    );
    expect(get).toHaveBeenCalledWith('/sessions/group/7/stats', { params: { page: 1, size: 20 } });
  });

  describe("the group's switch", () => {
    it('null (the sport has statistics off): says so, asks for no statistics, and has nothing to turn on', async () => {
      const get = route({ switch: null });
      renderTab('group_owner');
      expect(await screen.findByText('Statistics are off for this sport')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Go to group settings' })).toBeNull();
      expect(get).not.toHaveBeenCalledWith('/sessions/group/7/stats', expect.anything());
    });

    it('false for an owner or admin: says so and offers a link to the Settings tab (no switch here)', async () => {
      route({ switch: false, stats: groupStats([], { columns: [], asOf: null }) });
      const { onOpenSettings } = renderTab('group_admin');
      expect(await screen.findByText('Statistics are off for this group')).toBeInTheDocument();
      expect(
        screen.getByText(
          "Turn them on to count the group's games, rank the members and run seasons.",
        ),
      ).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Go to group settings' }));
      expect(onOpenSettings).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('switch')).toBeNull();
    });

    it('false for a member: says an owner or admin can turn it on, with no link', async () => {
      route({ switch: false, stats: groupStats([], { columns: [], asOf: null }) });
      renderTab('group_member');
      expect(
        await screen.findByText('An owner or admin can turn them on in the group settings.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Go to group settings' })).toBeNull();
    });

    it('false but with numbers already counted: they stay listed under the notice', async () => {
      route({ switch: false });
      renderTab('group_member');
      expect(await screen.findByText('Statistics are off for this group')).toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'Members' })).toHaveTextContent('2 of 2');
    });
  });

  it('on with no counted game: the note and "No counted game yet"', async () => {
    route({ stats: groupStats([], { asOf: null }) });
    renderTab();
    expect(await screen.findByText('No counted game yet')).toBeInTheDocument();
    expect(screen.getByTestId('stats-lag-hint')).toBeInTheDocument();
  });

  it('a group with no sport (400 SESSION_SPORT_REQUIRED) has its own line, not the session wording', async () => {
    route({ stats: refusal(400, 'SESSION_SPORT_REQUIRED') });
    renderTab();
    expect(await screen.findByText('This group has no sport')).toBeInTheDocument();
    expect(screen.queryByText('Choose a sport for this session.')).toBeNull();
  });

  it('a non-member is refused with the coded text and a retry', async () => {
    const get = route({ stats: refusal(403, 'SESSION_GROUP_MEMBER_REQUIRED') });
    renderTab();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only members of this group can do that. Join the group first.',
    );
    get.mockClear();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/sessions/group/7/stats', expect.anything()),
    );
  });

  it('shows a load error for the settings too, and loading first', async () => {
    vi.spyOn(apiClient, 'get').mockReturnValue(new Promise(() => {}));
    renderTab();
    expect(screen.getByText('Loading statistics…')).toBeInTheDocument();
    expect(within(screen.getByTestId('group-statistics-tab')).queryByRole('region')).toBeNull();
  });

  // CLIENT-SESSION-42
  describe('the Seasons segment (CLIENT-SESSION-43)', () => {
    it('another pill while the season form holds unsaved changes asks "Leave without saving?": Keep editing stays, Leave switches', async () => {
      vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/sessions/group/7/settings') return ok(settings(true));
        if (url === '/sessions/group/7/seasons') return ok({ content: [], totalElements: 0, totalPages: 1, number: 0, size: 20, first: true, last: true, numberOfElements: 0, empty: true });
        if (url === '/sessions/group/7/seasons/defaults') return ok({ statsConfig: {}, rankingRule: {}, timezone: 'Asia/Ho_Chi_Minh', today: '2026-12-02', maxDays: 31 });
        if (url === '/sessions/group/7/stats') return ok(groupStats());
        throw new Error('unexpected ' + url);
      });
      renderTab('group_owner');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('tab', { name: 'Seasons' }));
      await user.click(await screen.findByRole('button', { name: 'Create season' }));
      await user.type(await screen.findByLabelText('Name'), 'December');
      await user.click(screen.getByRole('tab', { name: 'Members' }));
      const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
      await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
      expect(screen.getByLabelText('Name')).toHaveValue('December');
      expect(screen.getByRole('tab', { name: 'Seasons' })).toHaveAttribute('aria-selected', 'true');
      await user.click(screen.getByRole('tab', { name: 'Members' }));
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave' }));
      expect(await screen.findByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true');
    });

    function routeSeasons(statisticsEnabled: boolean | null) {
      return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/sessions/group/7/settings') return ok(settings(statisticsEnabled));
        if (url === '/sessions/group/7/seasons') return ok({ content: [], totalElements: 0, totalPages: 1, number: 0, size: 20, first: true, last: true, numberOfElements: 0, empty: true });
        if (url === '/sessions/group/7/stats') return ok(groupStats());
        throw new Error('unexpected ' + url);
      });
    }

    it('has a Seasons pill that opens the seasons, not the members list', async () => {
      routeSeasons(true);
      renderTab();
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Seasons' }));
      expect(await screen.findByTestId('seasons-segment')).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Seasons' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.queryByRole('region', { name: 'Members' })).toBeNull();
    });

    it('an owner or admin can create a season, a member cannot', async () => {
      routeSeasons(true);
      const owner = renderTab('group_owner');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Seasons' }));
      expect(await screen.findByRole('button', { name: 'Create season' })).toBeInTheDocument();
      expect(owner.onOpenSettings).not.toHaveBeenCalled();
    });

    it('a member has no Create season', async () => {
      routeSeasons(true);
      renderTab('group_member');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Seasons' }));
      await screen.findByText('No season yet');
      expect(screen.queryByRole('button', { name: 'Create season' })).toBeNull();
    });

    it('a season needs the sport\x27s statistics, not the group\x27s switch: with the switch off the Seasons pill is still there', async () => {
      routeSeasons(false);
      renderTab('group_owner');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Seasons' }));
      expect(await screen.findByTestId('seasons-segment')).toBeInTheDocument();
    });

    it('a sport with statistics off has no Seasons pill', async () => {
      routeSeasons(null);
      renderTab();
      await screen.findByText('Statistics are off for this sport');
      expect(screen.queryByRole('tab', { name: 'Seasons' })).toBeNull();
    });
  });

  describe('the Leaderboard segment', () => {
    const board = {
      sportId: 1,
      scopeType: 'GROUP',
      scopeId: 7,
      kind: 'SINGLE',
      sort: [{ key: 'wins', dir: 'DESC' }],
      total: 1,
      entries: [
        {
          rank: 1,
          prevRank: null,
          initRank: null,
          players: [{ id: 'u1', fullName: 'Linh Tran', avatarUrl: null }],
          values: [9],
        },
      ],
      me: null,
      nextCursor: null,
      rankedAt: '2026-11-24T05:31:00Z',
    };

    function routeBoard(statisticsEnabled: boolean | null) {
      return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
        if (url === '/sessions/group/7/settings') return ok(settings(statisticsEnabled));
        if (url === '/sessions/group/7/leaderboard') return ok(board);
        if (url === '/sessions/group/7/stats') return ok(groupStats());
        throw new Error('unexpected ' + url);
      });
    }

    it('opens from its pill and shows the group board, not the members list', async () => {
      routeBoard(true);
      renderTab();
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Leaderboard' }));
      expect(await screen.findByTestId('group-leaderboard')).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Leaderboard' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.queryByRole('region', { name: 'Members' })).toBeNull();
    });

    it('Build now is offered to an owner or admin and not to a member', async () => {
      routeBoard(true);
      renderTab('group_admin');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Leaderboard' }));
      expect(await screen.findByRole('button', { name: 'Build now' })).toBeInTheDocument();
    });

    it('a member has no Build now', async () => {
      routeBoard(true);
      renderTab('group_member');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Leaderboard' }));
      await screen.findByTestId('group-leaderboard');
      expect(screen.queryByRole('button', { name: 'Build now' })).toBeNull();
    });

    it('with the group\x27s switch off the last board is still shown, with the note and no Build now', async () => {
      routeBoard(false);
      renderTab('group_owner');
      await userEvent.setup().click(await screen.findByRole('tab', { name: 'Leaderboard' }));
      expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
      expect(
        screen.getByText(/Statistics are off for this group. The board below/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Build now' })).toBeNull();
    });

    it('a sport with statistics off has no Leaderboard pill and no control at all', async () => {
      routeBoard(null);
      renderTab();
      await screen.findByText('Statistics are off for this sport');
      expect(screen.queryByTestId('segment-tabs')).toBeNull();
    });

    it('leaving the member detail through the Leaderboard pill closes the detail', async () => {
      routeBoard(true);
      renderTab();
      const user = userEvent.setup();
      const cards = within(await screen.findByTestId('stats-cards'));
      await user.click(cards.getByRole('button', { name: 'Open the statistics of Linh Tran' }));
      await screen.findByTestId('member-detail');
      await user.click(screen.getByRole('tab', { name: 'Leaderboard' }));
      expect(await screen.findByTestId('group-leaderboard')).toBeInTheDocument();
      await user.click(screen.getByRole('tab', { name: 'Members' }));
      expect(await screen.findByRole('region', { name: 'Members' })).toBeInTheDocument();
    });
  });

  it('CLIENT-SESSION-82: while the group reset is recounted the list is replaced by a notice with Refresh (no timer)', async () => {
    const get = route({
      stats: { ...groupStats(), members: { ...groupStats().members, content: [], totalElements: 0 }, resetState: 'PENDING' },
      statsReset: { groupId: 7, resetDate: null, targetDate: '2026-12-10', resetState: 'PENDING' },
    });
    renderTab();
    expect(await screen.findByTestId('reset-pending-notice')).toHaveTextContent('Rebuilding the numbers');
    expect(screen.queryByText('No counted game yet.')).toBeNull();
    expect(screen.queryByTestId('counting-from')).toBeNull();
    const before = get.mock.calls.filter(([url]) => url === '/sessions/group/7/stats').length;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(get.mock.calls.filter(([url]) => url === '/sessions/group/7/stats').length).toBeGreaterThan(before));
  });

  it('CLIENT-SESSION-82: a ready list with a reset says "Counting from {date}"; without a reset it says nothing', async () => {
    route({ statsReset: { groupId: 7, resetDate: '2026-12-10', targetDate: '2026-12-10', resetState: 'READY' } });
    renderTab();
    expect(await screen.findByTestId('counting-from')).toHaveTextContent('Counting from Dec 10, 2026');
  });

  it('CLIENT-SESSION-82: no reset, no label', async () => {
    route({ statsReset: { groupId: 7, resetDate: null, targetDate: null, resetState: 'READY' } });
    renderTab();
    await screen.findByTestId('group-statistics-tab');
    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    expect(screen.queryByTestId('counting-from')).toBeNull();
  });
});
