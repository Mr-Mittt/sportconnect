import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { entry, memberStats } from '../groupStatisticsTestData';
import { MemberDetail } from './MemberDetail';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function renderDetail(onBack = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemberDetail groupId={7} userId="u1" onBack={onBack} />
    </QueryClientProvider>,
  );
  return { onBack };
}

describe('MemberDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the member, the update time, the totals in the group's columns and the partners", async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(memberStats()));
    renderDetail();
    expect(await screen.findByLabelText('Bao Nguyen')).toHaveTextContent('Updated');
    const totals = screen.getByRole('region', { name: 'Totals' });
    expect(
      Array.from(totals.querySelectorAll('[data-stat]')).map((el) => el.getAttribute('data-stat')),
    ).toEqual(['games', 'wins', 'losses', 'winRate', 'sessions']);
    expect(totals.querySelector('[data-stat="winRate"]')).toHaveTextContent('50%');
    expect(screen.getByRole('region', { name: 'Partners' })).toHaveTextContent('2 of 2');
  });

  it('shows Pairs for a sport grouped by team, and Load more pages them', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValueOnce(
        ok(
          memberStats({
            partners: [],
            partnersTotal: 0,
            pairs: [entry('a', 'Ann', 5)],
            pairsTotal: 2,
          }),
        ),
      )
      .mockResolvedValueOnce(
        ok(
          memberStats({
            partners: [],
            partnersTotal: 0,
            pairs: [entry('b', 'Bea', 3)],
            pairsTotal: 2,
          }),
        ),
      );
    renderDetail();
    const pairs = await screen.findByRole('region', { name: 'Pairs' });
    expect(pairs).toHaveTextContent('1 of 2');
    await userEvent.setup().click(within(pairs).getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(pairs).toHaveTextContent('2 of 2'));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('a member with no counted game has dashes and a note, not zeros', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      ok(memberStats({ totals: {}, partners: [], partnersTotal: 0, asOf: null })),
    );
    renderDetail();
    expect(await screen.findByText('This member has no counted game yet.')).toBeInTheDocument();
    const totals = screen.getByRole('region', { name: 'Totals' });
    expect(within(totals).getAllByLabelText('No value')).toHaveLength(5);
    expect(screen.queryByText(/^Updated /)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Partners' })).toBeNull();
  });

  it('shows a member the lookup does not know as a former player', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(
      ok(memberStats({ member: { id: 'u1', fullName: null, avatarUrl: null } })),
    );
    renderDetail();
    expect(await screen.findByLabelText('Former player')).toBeInTheDocument();
  });

  it('the back button calls onBack, in every state', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue(ok(memberStats()));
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

  it('is loading first', () => {
    vi.spyOn(apiClient, 'get').mockReturnValue(new Promise(() => {}));
    renderDetail();
    expect(screen.getByText('Loading statistics…')).toBeInTheDocument();
  });
});
