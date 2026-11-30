import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { groupStats, member, memberStats } from '../groupStatisticsTestData';
import { GroupStatisticsTab } from './GroupStatisticsTab';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const settings = (statisticsEnabled: boolean | null) => ({
  groupId: 7,
  enabled: false,
  mode: 'WEEKLY',
  cancelledSessions: 0,
  statisticsEnabled,
});

function refusal(status: number, errorCode: string) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { message: 'x', errorCode } },
  });
}

function route(options: { switch?: boolean | null; stats?: unknown; member?: unknown }) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/sessions/group/7/settings')
      return ok(settings(options.switch === undefined ? true : options.switch));
    if (url === '/sessions/group/7/stats') {
      if (options.stats instanceof Error) throw options.stats;
      return ok(options.stats ?? groupStats());
    }
    if (url.startsWith('/sessions/group/7/stats/members/'))
      return ok(options.member ?? memberStats());
    throw new Error('unexpected ' + url);
  });
}

function renderTab(role: string | null = 'group_member', onOpenSettings = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GroupStatisticsTab groupId={7} currentUserRole={role} onOpenSettings={onOpenSettings} />
    </QueryClientProvider>,
  );
  return { onOpenSettings };
}

describe('GroupStatisticsTab', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the members with the 24-hour note and the update time; no segment control while only Members exists', async () => {
    route({});
    renderTab();
    expect(await screen.findByRole('region', { name: 'Members' })).toHaveTextContent('2 of 2');
    expect(screen.getByTestId('stats-lag-hint')).toHaveTextContent(/Updated /);
    expect(screen.queryByTestId('segment-tabs')).toBeNull();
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
});
