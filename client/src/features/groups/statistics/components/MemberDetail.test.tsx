import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { entry, memberStats } from '../groupStatisticsTestData';
import { opponent, opponentsPage, pair, pairsPage } from '../headToHeadTestData';
import { mockMemberDetailApi } from '../statisticsTestApi';
import { MemberDetail } from './MemberDetail';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function renderDetail(onBack = vi.fn(), season?: { id: number; name: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemberDetail
        groupId={7}
        userId="u1"
        onBack={onBack}
        seasonId={season?.id}
        seasonName={season?.name}
      />
    </QueryClientProvider>,
  );
  return { onBack };
}

describe('MemberDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the member, the update time and the totals in the group's columns in the member's own card, in one line, with no Partners list", async () => {
    mockMemberDetailApi({ member: memberStats() });
    renderDetail();
    expect(await screen.findByLabelText('Bao Nguyen')).toHaveTextContent('Updated');
    const card = screen.getByRole('region', { name: 'Bao Nguyen' });
    const totals = within(card).getByTestId('member-totals'); // the totals live in the member's card, not in a card of their own
    expect(
      Array.from(totals.querySelectorAll('[data-stat]')).map((el) => el.getAttribute('data-stat')),
    ).toEqual(['games', 'wins', 'losses', 'winRate', 'sessions']);
    expect(totals.querySelector('[data-stat="winRate"]')).toHaveTextContent('Win rate:50%');
    expect(totals.querySelector('[data-stat="games"]')).toHaveTextContent('Games:8');
    expect(screen.queryByRole('region', { name: 'Totals' })).toBeNull();
    // a partner sport has no Partners list of its own any more: "With a partner" in the Head-to-head section shows the partners
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
  });

  it('shows Pairs for a sport grouped by team, and Load more pages them', async () => {
    const get = mockMemberDetailApi({
      member: () => {
        throw new Error('replaced below');
      },
    });
    get.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url.includes('/h2h/')) return ok(opponentsPage([]));
      const second = config?.params?.page === 1;
      return ok(
        memberStats({
          partners: [],
          partnersTotal: 0,
          pairs: [second ? entry('b', 'Bea', 3) : entry('a', 'Ann', 5)],
          pairsTotal: 2,
        }),
      );
    });
    renderDetail();
    const pairs = await screen.findByRole('region', { name: 'Pairs' });
    expect(pairs).toHaveTextContent('1 of 2');
    await userEvent.setup().click(within(pairs).getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(pairs).toHaveTextContent('2 of 2'));
    expect(get.mock.calls.filter(([url]) => String(url).includes('/stats/members/'))).toHaveLength(
      2,
    );
  });

  it('a member with no counted game has dashes and a note, not zeros', async () => {
    mockMemberDetailApi({
      member: memberStats({ totals: {}, partners: [], partnersTotal: 0, asOf: null }),
    });
    renderDetail();
    expect(await screen.findByText('This member has no counted game yet.')).toBeInTheDocument();
    const totals = screen.getByTestId('member-totals');
    expect(within(totals).getAllByLabelText('No value')).toHaveLength(5);
    expect(screen.queryByText(/^Updated /)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
  });

  it('shows a member the lookup does not know as a former player', async () => {
    mockMemberDetailApi({
      member: memberStats({ member: { id: 'u1', fullName: null, avatarUrl: null } }),
    });
    renderDetail();
    expect(await screen.findByLabelText('Former player')).toBeInTheDocument();
  });

  it('the back button calls onBack, in every state', async () => {
    mockMemberDetailApi({ member: memberStats() });
    const { onBack } = renderDetail();
    await screen.findByLabelText('Bao Nguyen'); // the loaded state (the loading state has its own back button, replaced on load)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: "Back to the members' statistics" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('shows the coded refusal with a retry when the request fails, and keeps the back button', async () => {
    const get = vi.spyOn(apiClient, 'get').mockRejectedValue(
      Object.assign(new Error('x'), {
        isAxiosError: true,
        response: {
          status: 403,
          data: { message: 'x', errorCode: 'SESSION_GROUP_MEMBER_REQUIRED' },
        },
      }),
    );
    renderDetail();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only members of this group can do that. Join the group first.',
    );
    expect(
      screen.getByRole('button', { name: "Back to the members' statistics" }),
    ).toBeInTheDocument();
    get.mockClear();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(get).toHaveBeenCalled());
  });

  it("CLIENT-SESSION-56: shows the Head-to-head section for the group (all time) after the member's numbers, with the first page of opponents", async () => {
    const get = mockMemberDetailApi({
      member: memberStats(),
      opponents: opponentsPage([opponent('o1', 'Sam Lee', 3, 1)]),
    });
    renderDetail();
    const section = await screen.findByRole('region', { name: 'Head-to-head' });
    expect(within(section).getByText('All time')).toBeInTheDocument();
    expect(await within(section).findAllByText('Sam Lee')).not.toHaveLength(0);
    expect(get).toHaveBeenCalledWith('/sessions/group/7/h2h/members/u1/opponents', {
      params: { page: 0, size: 50 },
    });
  });

  it('CLIENT-SESSION-56: opened from a season, the section reads that season and names it', async () => {
    const get = mockMemberDetailApi({
      member: memberStats(),
      opponents: opponentsPage([opponent('o1', 'Sam Lee', 3, 1)]),
    });
    renderDetail(vi.fn(), { id: 5, name: 'December league' });
    const section = await screen.findByRole('region', { name: 'Head-to-head' });
    expect(within(section).getByText('Season: December league')).toBeInTheDocument();
    await within(section).findAllByText('Sam Lee');
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/5/h2h/members/u1/opponents', {
      params: { page: 0, size: 50 },
    });
  });

  it('CLIENT-SESSION-56: a member with no counted game has no Head-to-head section and no request for it', async () => {
    const get = mockMemberDetailApi({
      member: memberStats({ totals: {}, partners: [], partnersTotal: 0, asOf: null }),
    });
    renderDetail();
    await screen.findByText('This member has no counted game yet.');
    expect(screen.queryByRole('region', { name: 'Head-to-head' })).toBeNull();
    expect(get.mock.calls.some(([url]) => String(url).includes('/h2h/'))).toBe(false);
  });

  it('CLIENT-SESSION-56: "With a partner" shows for a sport grouped by partner and not for one grouped by team', async () => {
    mockMemberDetailApi({
      member: memberStats(),
      opponents: opponentsPage([opponent('o1', 'Sam Lee', 3, 1)]),
      pairs: pairsPage([pair('a', 'Ann Ray', 'b', 'Bo Kim', 2, 1)]),
    });
    renderDetail();
    expect(await screen.findByText('With a partner')).toBeInTheDocument();
  });

  it('CLIENT-SESSION-56: a sport grouped by team has no "With a partner" part', async () => {
    mockMemberDetailApi({
      member: memberStats({
        partners: [],
        partnersTotal: 0,
        pairs: [entry('a', 'Ann', 5)],
        pairsTotal: 1,
      }),
      opponents: opponentsPage([opponent('o1', 'Sam Lee', 3, 1)]),
    });
    renderDetail();
    const section = await screen.findByRole('region', { name: 'Head-to-head' });
    await within(section).findAllByText('Sam Lee');
    expect(screen.queryByText('With a partner')).toBeNull();
  });

  it('is loading first', () => {
    vi.spyOn(apiClient, 'get').mockReturnValue(new Promise(() => {}));
    renderDetail();
    expect(screen.getByText('Loading statistics…')).toBeInTheDocument();
  });

  it('CLIENT-SESSION-82: while the group reset is recounted the card is replaced by a notice with Refresh', async () => {
    const get = mockMemberDetailApi({ member: { ...memberStats(), resetState: 'PENDING' } });
    renderDetail();
    expect(await screen.findByTestId('reset-pending-notice')).toHaveTextContent('Rebuilding the numbers');
    expect(screen.queryByTestId('member-totals')).toBeNull();
    const before = get.mock.calls.length;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(before));
  });

  it('CLIENT-SESSION-82: a group member with a reset date shows "Counting from"; a season member never does', async () => {
    mockMemberDetailApi({ member: memberStats() });
    const first = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemberDetail groupId={7} userId="u1" onBack={() => {}} resetDate="2026-12-10" />
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId('counting-from')).toHaveTextContent('Counting from Dec 10, 2026');
    first.unmount();
    mockMemberDetailApi({ member: memberStats() });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemberDetail groupId={7} userId="u1" onBack={() => {}} seasonId={3} seasonName="Nov" resetDate="2026-12-10" />
      </QueryClientProvider>,
    );
    await screen.findByTestId('member-totals');
    expect(screen.queryByTestId('counting-from')).toBeNull();
  });
});
