import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { makeSeason } from '../seasonTestData';
import type { Season } from '../types';
import { SeasonStatistics } from './SeasonStatistics';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const player = (id: string, fullName: string) => ({ id, fullName, avatarUrl: null });
const stats = (rows: Array<[string, string]>) => ({
  sportId: 1,
  columns: ['games', 'wins', 'losses', 'winRate'],
  members: {
    content: rows.map(([id, name]) => ({
      member: player(id, name),
      values: { games: 8, wins: 5, losses: 3, winRate: 0.625 },
    })),
    totalElements: rows.length,
    totalPages: 1,
    number: 0,
    size: 20,
    last: true,
  },
  asOf: rows.length === 0 ? null : '2026-11-24T05:31:00Z',
});
const memberDetail = {
  sportId: 1,
  columns: ['games', 'wins', 'losses', 'winRate'],
  member: player('u1', 'Linh Tran'),
  totals: { games: 8, wins: 5, losses: 3, winRate: 0.625 },
  pairs: [],
  pairsTotal: 0,
  partners: [],
  partnersTotal: 0,
  asOf: '2026-11-24T05:31:00Z',
};
const failure = (status: number, errorCode: string) => ({
  isAxiosError: true,
  response: { status, data: { success: false, message: 'English prose', data: null, errorCode } },
});

function renderStats(season: Season, answer: unknown) {
  const get = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/sessions/group/7/seasons/4/stats') {
      if (answer instanceof Error || (answer as { isAxiosError?: boolean }).isAxiosError)
        throw answer;
      return ok(answer) as never;
    }
    if (url === '/sessions/group/7/seasons/4/stats/members/u1') return ok(memberDetail) as never;
    throw new Error(`unexpected GET ${url}`);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SeasonStatistics groupId={7} season={season} />
    </QueryClientProvider>,
  );
  return { get };
}

const ongoing = makeSeason({ id: 4, status: 'ONGOING' });

describe('SeasonStatistics', () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads the season's own endpoint and lists its members, with the 24-hour note until it is finalised", async () => {
    const { get } = renderStats(
      ongoing,
      stats([
        ['u1', 'Linh Tran'],
        ['u2', 'Minh Khoa'],
      ]),
    );
    expect((await screen.findAllByText('Linh Tran')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Minh Khoa').length).toBeGreaterThan(0);
    expect(get).toHaveBeenCalledWith('/sessions/group/7/seasons/4/stats', expect.anything());
    expect(screen.getByTestId('season-lag-note')).toHaveTextContent('up to 24 hours');
  });

  it('a finalised season has no 24-hour note', async () => {
    renderStats(makeSeason({ id: 4, status: 'FINALISED' }), stats([['u1', 'Linh Tran']]));
    await screen.findAllByText('Linh Tran');
    expect(screen.queryByTestId('season-lag-note')).toBeNull();
  });

  it("opens a member in place through the season's member endpoint, and goes back", async () => {
    const user = userEvent.setup();
    const { get } = renderStats(ongoing, stats([['u1', 'Linh Tran']]));
    await user.click((await screen.findAllByText('Linh Tran'))[0]);
    expect(await screen.findByTestId('member-detail')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      '/sessions/group/7/seasons/4/stats/members/u1',
      expect.anything(),
    );
    await user.click(screen.getByRole('button', { name: "Back to the members' statistics" }));
    expect((await screen.findAllByText('Linh Tran')).length).toBeGreaterThan(0);
  });

  it('says nothing is counted yet when no member has a counted game', async () => {
    renderStats(ongoing, stats([]));
    expect(await screen.findByText('Nothing counted yet')).toBeInTheDocument();
    expect(
      screen.getByText('Members appear after a session of the season is counted.'),
    ).toBeInTheDocument();
  });

  it('a season that has not started says so and reads nothing', () => {
    const { get } = renderStats(makeSeason({ id: 4, status: 'SCHEDULED' }), stats([]));
    expect(screen.getByText('The season has not started')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('a coded refusal is shown with its own copy and a retry', async () => {
    renderStats(ongoing, failure(403, 'SESSION_GROUP_MEMBER_REQUIRED'));
    expect(await screen.findByRole('alert')).not.toHaveTextContent('English prose');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
