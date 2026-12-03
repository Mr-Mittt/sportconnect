import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { entry, memberStats } from '../groupStatisticsTestData';
import { opponent, opponentsPage, pair, pairsPage, TWELVE_OPPONENTS } from '../headToHeadTestData';
import { mockMemberDetailApi } from '../statisticsTestApi';
import { MemberHeadToHead } from './MemberHeadToHead';

const PARTNERS = [entry('p1', 'Linh Tran', 5), entry('p2', 'Minh Khoa', 3)];

function renderSection(props: Partial<Parameters<typeof MemberHeadToHead>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemberHeadToHead groupId={7} userId="u1" memberName="Bao Nguyen" partners={[]} {...props} />
    </QueryClientProvider>,
  );
}

const section = () => screen.findByRole('region', { name: 'Head-to-head' });

/** Renders a partner sport's section and opens its "With a partner" pill (the opponents view is the default). */
async function renderPartnerView(props: Partial<Parameters<typeof MemberHeadToHead>[0]> = {}) {
  const view = renderSection({ partners: PARTNERS, ...props });
  await userEvent.setup().click(await screen.findByRole('tab', { name: 'With a partner' }));
  return view;
}

const codedError = Object.assign(new Error('x'), {
  isAxiosError: true,
  response: { status: 403, data: { message: 'x', errorCode: 'SESSION_GROUP_MEMBER_REQUIRED' } },
});

describe('MemberHeadToHead', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is loading first', async () => {
    vi.spyOn(apiClient, 'get').mockReturnValue(new Promise(() => {}));
    renderSection();
    expect(await screen.findByText('Loading the head-to-head...')).toBeInTheDocument();
  });

  it('names the scope: all time for the group, the season for a season', async () => {
    mockMemberDetailApi({
      member: memberStats(),
      opponents: opponentsPage([opponent('o1', 'Sam', 1, 1)]),
    });
    const { unmount } = renderSection();
    expect(within(await section()).getByText('All time')).toBeInTheDocument();
    unmount();
    renderSection({ seasonId: 5, seasonName: 'December league' });
    expect(within(await section()).getByText('Season: December league')).toBeInTheDocument();
  });

  it('shows a coded refusal with a retry when the opponents fail to load', async () => {
    const get = vi.spyOn(apiClient, 'get').mockRejectedValue(codedError);
    renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only members of this group can do that. Join the group first.',
    );
    get.mockClear();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(get).toHaveBeenCalled());
  });

  it('falls back to its own line for an error with no known code', async () => {
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('boom'));
    renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Could not load this member's head-to-head.",
    );
  });

  it('a member with no games gets an empty state, not an error', async () => {
    mockMemberDetailApi({ member: memberStats(), opponents: opponentsPage([]) });
    renderSection();
    expect(await screen.findByText('No head-to-head games yet.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByTestId('h2h-tiles')).toBeNull();
  });

  describe('the opponents', () => {
    it('shows one card with "Most won against" and "Most lost to", then the first ten opponents, most games first, and "Show all (12)"', async () => {
      mockMemberDetailApi({ member: memberStats(), opponents: opponentsPage(TWELVE_OPPONENTS) });
      renderSection();
      const root = await section();
      const tiles = await within(root).findByTestId('h2h-tiles');
      // most won against: Linh Tran (7 wins of 10 games); most lost to: Tuan Do (5 losses of 7 games); both in the one card
      await waitFor(() =>
        expect(within(tiles).getByTestId('h2h-tile-won')).toHaveTextContent('7 W'),
      );
      expect(within(tiles).getByTestId('h2h-tile-won')).toHaveTextContent('of 10 games');
      expect(within(tiles).getByText('Most won against')).toBeInTheDocument();
      expect(within(tiles).getByText('Most lost to')).toBeInTheDocument();
      expect(within(tiles).getByText('Linh Tran')).toBeInTheDocument();
      expect(within(tiles).getByTestId('h2h-tile-lost')).toHaveTextContent('5 L');
      expect(within(tiles).getByTestId('h2h-tile-lost')).toHaveTextContent('of 7 games');
      expect(within(tiles).getByText('Tuan Do')).toBeInTheDocument();

      const list = within(root).getByTestId('h2h-opponents');
      expect(within(list).getAllByTestId('h2h-row')).toHaveLength(10);
      expect(within(list).getByText('12 opponents')).toBeInTheDocument();
      expect(within(list).queryByText('Thu Huynh')).toBeNull();
      await userEvent.setup().click(within(list).getByRole('button', { name: 'Show all (12)' }));
      expect(within(list).getAllByTestId('h2h-row')).toHaveLength(12);
      expect(within(list).getByText('Thu Huynh')).toBeInTheDocument();
      await userEvent.setup().click(within(list).getByRole('button', { name: 'Show fewer' }));
      expect(within(list).getAllByTestId('h2h-row')).toHaveLength(10);
    });

    it('has no "Show all" for ten opponents or fewer', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS.slice(0, 10)),
      });
      renderSection();
      const list = await screen.findByTestId('h2h-opponents');
      expect(within(list).queryByRole('button', { name: /Show all/ })).toBeNull();
    });

    it("writes each result out as text for a screen reader, from the member's side", async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('o1', 'Linh Tran', 7, 3)]),
      });
      renderSection();
      const row = await screen.findByTestId('h2h-row');
      expect(within(row).getByText('7 won, 3 lost, 10 games')).toBeInTheDocument();
      expect(within(row).getByText('10 games')).toBeInTheDocument();
      expect(row.querySelector('[data-testid="h2h-bar"]')).toHaveAttribute('aria-hidden', 'true');
    });

    it('says a player has not won against anyone yet instead of naming a "most won against"', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('o1', 'Linh Tran', 0, 3), opponent('o2', 'Minh', 0, 1)]),
      });
      renderSection();
      expect(await screen.findByTestId('h2h-tile-no-wins')).toHaveTextContent(
        'Bao Nguyen has not won against anyone yet.',
      );
      expect(screen.queryByTestId('h2h-tile-won')).toBeNull();
      expect(screen.getByTestId('h2h-tile-lost')).toHaveTextContent('3 L'); // the other half still names someone
    });

    it('says a player has not lost to anyone yet instead of naming a "most lost to"', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('o1', 'Linh Tran', 3, 0), opponent('o2', 'Minh', 1, 0)]),
      });
      renderSection();
      expect(await screen.findByTestId('h2h-tile-no-losses')).toHaveTextContent(
        'Bao Nguyen has not lost to anyone yet.',
      );
      expect(screen.queryByTestId('h2h-tile-lost')).toBeNull();
      expect(screen.getByTestId('h2h-tile-won')).toHaveTextContent('3 W');
    });

    it('shows draws only for a sport that keeps them', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('o1', 'Linh Tran', 2, 1, 1)]),
      });
      const { unmount } = renderSection();
      const row = await screen.findByTestId('h2h-row');
      expect(within(row).getByText('2 won, 1 drawn, 1 lost, 4 games')).toBeInTheDocument();
      expect(within(screen.getByTestId('h2h-legend')).getByText('Drawn')).toBeInTheDocument();
      unmount();
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('o1', 'Linh Tran', 2, 1)]),
      });
      renderSection();
      await screen.findByTestId('h2h-row');
      expect(within(screen.getByTestId('h2h-legend')).queryByText('Drawn')).toBeNull();
    });

    it('a player the lookup does not know is a former player, and the signed-in user is marked', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage([opponent('gone', null, 1, 1), opponent('me', 'Me Myself', 1, 0)]),
      });
      renderSection({ meId: 'ME' });
      const list = await screen.findByTestId('h2h-opponents');
      expect(within(list).getByText('Former player')).toBeInTheDocument();
      expect(within(list).getByText('(You)')).toBeInTheDocument();
    });

    it('waits for every page before naming the tiles, and says the rest is loading', async () => {
      let release: (value: unknown) => void = () => {};
      const first = Array.from({ length: 50 }, (_, n) => opponent(`o${n}`, `O${n}`, 1, 0));
      const get = vi.spyOn(apiClient, 'get');
      get.mockResolvedValueOnce({
        data: {
          success: true,
          message: '',
          timestamp: '',
          data: opponentsPage(first, { total: 51 }),
        },
      });
      get.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
      renderSection();
      const tiles = await screen.findByTestId('h2h-tiles');
      expect(within(tiles).getAllByText('Loading...')).toHaveLength(2);
      expect(screen.getByText('Loading the rest of the opponents...')).toBeInTheDocument();
      release({
        data: {
          success: true,
          message: '',
          timestamp: '',
          data: opponentsPage([opponent('late', 'Late Lee', 0, 4)], { total: 51 }),
        },
      });
      // the opponent on the second page has the most losses: the tile could not have known before
      await waitFor(() => expect(within(tiles).getByTestId('h2h-tile-lost')).toBeInTheDocument());
      // the late opponent has the most losses (and no win): the lost half names them, the won half still names the first opponent
      expect(within(tiles).getAllByText('Late Lee')).toHaveLength(1);
      expect(within(tiles).getByTestId('h2h-tile-won')).toHaveTextContent('1 W');
      expect(screen.queryByText('Loading the rest of the opponents...')).toBeNull();
    });

    it('when a later page fails the tiles show a dash, the list says so, and Try again finishes the load', async () => {
      const first = Array.from({ length: 50 }, (_, n) => opponent(`o${n}`, `O${n}`, 1, 0));
      const get = vi.spyOn(apiClient, 'get');
      get.mockResolvedValueOnce({
        data: {
          success: true,
          message: '',
          timestamp: '',
          data: opponentsPage(first, { total: 51 }),
        },
      });
      get.mockRejectedValueOnce(new Error('boom'));
      renderSection();
      expect(
        await screen.findByText('Could not load the rest of the opponents.'),
      ).toBeInTheDocument();
      const tiles = screen.getByTestId('h2h-tiles');
      expect(within(tiles).getAllByText('–')).toHaveLength(2);
      get.mockResolvedValueOnce({
        data: {
          success: true,
          message: '',
          timestamp: '',
          data: opponentsPage([opponent('late', 'Late Lee', 0, 4)], { total: 51 }),
        },
      });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(within(tiles).getAllByText('Late Lee')).toHaveLength(1));
    });
  });

  describe('the two views (CLIENT-SESSION-56, owner 2026-12-03)', () => {
    it('a partner sport has two pills, opens on Against opponents, and shows one list at a time', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([pair('a', 'Ann Ray', 'b', 'Bo Kim', 3, 2)]),
      });
      renderSection({ partners: PARTNERS });
      const tabs = await screen.findByTestId('h2h-segments');
      expect(
        within(tabs)
          .getAllByRole('tab')
          .map((tab) => tab.textContent),
      ).toEqual(['Against opponents', 'With a partner']);
      expect(within(tabs).getByRole('tab', { name: 'Against opponents' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(await screen.findByTestId('h2h-opponents')).toBeInTheDocument();
      expect(screen.queryByTestId('h2h-partner')).toBeNull();

      const user = userEvent.setup();
      await user.click(within(tabs).getByRole('tab', { name: 'With a partner' }));
      expect(await screen.findByTestId('h2h-partner')).toBeInTheDocument();
      expect(screen.queryByTestId('h2h-opponents')).toBeNull();
      expect(within(tabs).getByRole('tab', { name: 'With a partner' })).toHaveAttribute(
        'aria-selected',
        'true',
      );

      await user.click(within(tabs).getByRole('tab', { name: 'Against opponents' }));
      expect(await screen.findByTestId('h2h-opponents')).toBeInTheDocument();
      expect(screen.queryByTestId('h2h-partner')).toBeNull();
    });

    it('a sport with no partners has no pills and the opponents list carries its own heading', async () => {
      mockMemberDetailApi({ member: memberStats(), opponents: opponentsPage(TWELVE_OPPONENTS) });
      renderSection({ partners: [] });
      const list = await screen.findByTestId('h2h-opponents');
      expect(within(list).getByRole('heading', { name: 'Against opponents' })).toBeInTheDocument();
      expect(screen.queryByTestId('h2h-segments')).toBeNull();
      expect(screen.queryByRole('tab')).toBeNull();
    });

    it('with the pills the opponents list has no heading of its own (the pill is its title)', async () => {
      mockMemberDetailApi({ member: memberStats(), opponents: opponentsPage(TWELVE_OPPONENTS) });
      renderSection({ partners: PARTNERS });
      const list = await screen.findByTestId('h2h-opponents');
      expect(within(list).queryByRole('heading')).toBeNull();
    });

    it('asks for the partners the detail has not loaded only once the partner pill is open, and not again after a failure', async () => {
      const fetchNextPage = vi.fn();
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([]),
      });
      const more = {
        hasNextPage: true,
        isFetchingNextPage: false,
        isPageError: false,
        fetchNextPage,
      };
      const { unmount } = renderSection({ partners: PARTNERS, morePartners: more });
      await screen.findByTestId('h2h-opponents');
      expect(fetchNextPage).not.toHaveBeenCalled();
      await userEvent.setup().click(screen.getByRole('tab', { name: 'With a partner' }));
      await waitFor(() => expect(fetchNextPage).toHaveBeenCalled());
      unmount();

      fetchNextPage.mockClear();
      await renderPartnerView({ morePartners: { ...more, isPageError: true } });
      await screen.findByLabelText('Partner');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(fetchNextPage).not.toHaveBeenCalled();
    });
  });

  describe('with a partner', () => {
    const pairsFor = (partnerId: string) =>
      partnerId === 'p1'
        ? pairsPage(
            [pair('a', 'Ann Ray', 'b', 'Bo Kim', 3, 2), pair('c', 'Cy Doe', 'd', 'Di Fox', 2, 1)],
            { partner: { id: 'p1', fullName: 'Linh Tran', avatarUrl: null } },
          )
        : pairsPage([pair('e', 'Eli Joy', 'f', 'Fay Lan', 1, 0)], {
            partner: { id: 'p2', fullName: 'Minh Khoa', avatarUrl: null },
          });

    it('is not there for a sport with no partners', async () => {
      mockMemberDetailApi({ member: memberStats(), opponents: opponentsPage(TWELVE_OPPONENTS) });
      renderSection({ partners: [] });
      await screen.findByTestId('h2h-opponents');
      expect(screen.queryByTestId('h2h-partner')).toBeNull();
    });

    it("lists the member's partners with their games and asks for the first one's pairs", async () => {
      const get = mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: (partnerId) => pairsFor(partnerId),
      });
      await renderPartnerView({ partners: PARTNERS });
      const select = await screen.findByLabelText('Partner');
      expect(
        within(select)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['Linh Tran (5 games)', 'Minh Khoa (3 games)']);
      expect(select).toHaveValue('p1');
      await waitFor(() =>
        expect(get).toHaveBeenCalledWith('/sessions/group/7/h2h/members/u1/partners/p1/pairs', {
          params: { page: 0, size: 50 },
        }),
      );
    });

    it('shows one summary beside the select (games, wins, losses against all pairs) and each opposing pair as two players', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: (partnerId) => pairsFor(partnerId),
      });
      await renderPartnerView({ partners: PARTNERS });
      const summary = await screen.findByTestId('h2h-partner-summary');
      await waitFor(() => expect(summary).toHaveTextContent('8 games'));
      expect(within(summary).getByText('5 won, 3 lost, 8 games')).toBeInTheDocument();
      expect(within(summary).getByText('Against all pairs')).toBeInTheDocument();

      const part = screen.getByTestId('h2h-partner');
      const rows = within(part).getAllByTestId('h2h-row');
      expect(rows).toHaveLength(2);
      expect(within(rows[0]).getByText('Ann Ray')).toBeInTheDocument();
      expect(within(rows[0]).getByText('Bo Kim')).toBeInTheDocument();
      expect(within(rows[0]).getByText('&')).toBeInTheDocument();
      expect(
        within(part).getByText(/Bao Nguyen and Linh Tran against every pair/),
      ).toBeInTheDocument();
    });

    it('choosing another partner reads that partner and replaces the list and the summary', async () => {
      const get = mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: (partnerId) => pairsFor(partnerId),
      });
      await renderPartnerView({ partners: PARTNERS });
      const select = await screen.findByLabelText('Partner');
      await screen.findByText('Ann Ray');
      await userEvent.setup().selectOptions(select, 'p2');
      expect(await screen.findByText('Eli Joy')).toBeInTheDocument();
      expect(screen.queryByText('Ann Ray')).toBeNull();
      await waitFor(() =>
        expect(screen.getByTestId('h2h-partner-summary')).toHaveTextContent('1 game'),
      );
      expect(get).toHaveBeenCalledWith('/sessions/group/7/h2h/members/u1/partners/p2/pairs', {
        params: { page: 0, size: 50 },
      });
    });

    it("a season's pairs are read from the season", async () => {
      const get = mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: (partnerId) => pairsFor(partnerId),
      });
      await renderPartnerView({ partners: PARTNERS, seasonId: 5, seasonName: 'December league' });
      await screen.findByText('Ann Ray');
      expect(get).toHaveBeenCalledWith(
        '/sessions/group/7/seasons/5/h2h/members/u1/partners/p1/pairs',
        { params: { page: 0, size: 50 } },
      );
    });

    it('says older games may not be listed only when the server says the row is capped', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([pair('a', 'Ann Ray', 'b', 'Bo Kim', 1, 0)], { capped: true }),
      });
      const { unmount } = await renderPartnerView({ partners: PARTNERS });
      expect(await screen.findByTestId('h2h-capped-note')).toHaveTextContent(
        'Older games may not be listed',
      );
      unmount();
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([pair('a', 'Ann Ray', 'b', 'Bo Kim', 1, 0)]),
      });
      await renderPartnerView({ partners: PARTNERS });
      await screen.findByText('Ann Ray');
      expect(screen.queryByTestId('h2h-capped-note')).toBeNull();
    });

    it('says so when the partner has no game against a pair', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([]),
      });
      await renderPartnerView({ partners: PARTNERS });
      expect(await screen.findByTestId('h2h-partner-empty')).toHaveTextContent(
        'No game with this partner against a pair yet.',
      );
    });

    it('shows ten pairs and Load more reveals ten more of the ones already loaded', async () => {
      const many = Array.from({ length: 25 }, (_, n) =>
        pair(`a${n}`, `A${n}`, `b${n}`, `B${n}`, 1, 0),
      );
      const get = mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage(many),
      });
      await renderPartnerView({ partners: PARTNERS });
      const part = await screen.findByTestId('h2h-partner');
      await waitFor(() => expect(within(part).getAllByTestId('h2h-row')).toHaveLength(10));
      await userEvent.setup().click(within(part).getByRole('button', { name: 'Load more' }));
      expect(within(part).getAllByTestId('h2h-row')).toHaveLength(20);
      await userEvent.setup().click(within(part).getByRole('button', { name: 'Load more' }));
      expect(within(part).getAllByTestId('h2h-row')).toHaveLength(25);
      expect(within(part).queryByRole('button', { name: 'Load more' })).toBeNull();
      // nothing more was requested: the 25 pairs came in one page
      expect(get.mock.calls.filter(([url]) => String(url).endsWith('/pairs'))).toHaveLength(1);
    });

    it('shows a partner with no games count by name only', async () => {
      mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => pairsPage([]),
      });
      await renderPartnerView({
        partners: [{ players: PARTNERS[0].players, values: { games: null } }],
      });
      const select = await screen.findByLabelText('Partner');
      expect(within(select).getByRole('option')).toHaveTextContent(/^Linh Tran$/);
    });

    it('a coded failure of the pairs is shown inside the partner view with a retry, and the opponents view still works', async () => {
      const get = mockMemberDetailApi({
        member: memberStats(),
        opponents: opponentsPage(TWELVE_OPPONENTS),
        pairs: () => {
          throw codedError;
        },
      });
      await renderPartnerView({ partners: PARTNERS });
      const part = await screen.findByTestId('h2h-partner');
      expect(await within(part).findByRole('alert')).toHaveTextContent(
        'Only members of this group can do that. Join the group first.',
      );
      // the opponents view is unaffected: its pill still shows the list
      await userEvent.setup().click(screen.getByRole('tab', { name: 'Against opponents' }));
      expect(await screen.findByTestId('h2h-opponents')).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('tab', { name: 'With a partner' }));
      const again = await screen.findByTestId('h2h-partner');
      await within(again).findByRole('alert');
      get.mockClear();
      await userEvent.setup().click(within(again).getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(get).toHaveBeenCalled());
    });
  });
});
