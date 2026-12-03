import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { board, entry, PAIRS_SCHEMA } from '@/features/leaderboard/leaderboardTestData';
import { makeSeason } from '../seasonTestData';
import type { Season } from '../types';
import { SeasonLeaderboard } from './SeasonLeaderboard';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const URL_BOARD = '/sessions/group/7/seasons/4/leaderboard';

const withInit = (
  rank: number,
  prevRank: number | null,
  initRank: number | null,
  id: string,
  name: string,
) => ({
  ...entry(rank, prevRank, [[id, name]]),
  initRank,
});

function renderBoard(season: Season, answer: unknown, canBuild = false, schema: unknown = null) {
  const get = vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === URL_BOARD) return ok(answer) as never;
    if (url === '/sports/1/result-schema') return ok(schema) as never;
    throw new Error(`unexpected GET ${url}`);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SeasonLeaderboard groupId={7} season={season} canBuild={canBuild} />
    </QueryClientProvider>,
  );
  return { get };
}

const ongoing = makeSeason({ id: 4, status: 'ONGOING', inheritRanks: true });
const finalised = (inheritRanks: boolean) =>
  makeSeason({ id: 4, status: 'FINALISED', inheritRanks, finalisedAt: '2026-12-01T00:00:00Z' });

describe('SeasonLeaderboard', () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads the season's own board and says when it was built, with the 24-hour note", async () => {
    const { get } = renderBoard(ongoing, board([withInit(1, 3, null, 'u1', 'Linh Tran')]));
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(
      URL_BOARD,
      expect.objectContaining({ params: expect.objectContaining({ kind: 'SINGLE' }) }),
    );
    expect(screen.getByTestId('board-ranked-line')).toHaveTextContent(
      /^Ranked .* · built every night$/,
    );
    expect(screen.getByTestId('season-board-note')).toHaveTextContent('up to 24 hours');
  });

  it('an ongoing season never shows a Started column: the arrow is the move since the last build', async () => {
    renderBoard(ongoing, board([withInit(1, 3, 6, 'u1', 'Linh Tran')]));
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByText(/Started/)).toBeNull();
    expect(
      within(screen.getByTestId('board-table')).getByText('2 places up since the last build'),
    ).toBeInTheDocument();
  });

  it('a finalised season that started from the group ranks shows Started and the move since the start', async () => {
    renderBoard(
      finalised(true),
      board([withInit(1, 2, 4, 'u1', 'Linh Tran'), withInit(2, 1, null, 'u2', 'Minh Khoa')]),
    );
    await screen.findByTestId('leaderboard-board');
    const table = screen.getByTestId('board-table');
    expect(within(table).getByRole('columnheader', { name: 'Started' })).toBeInTheDocument();
    const started = within(table).getAllByTestId('board-started');
    expect(started[0]).toHaveTextContent('#4');
    expect(started[1]).toHaveTextContent('–');
    // 4 -> 1 is three places up since the season started; the subject with no initRank shows no move
    expect(within(table).getByText('3 places up since the season started')).toBeInTheDocument();
    expect(within(table).queryByText(/since the last build/)).toBeNull();
    expect(screen.getByTestId('board-ranked-line')).toHaveTextContent(/^Final board, ranked /);
    expect(screen.getByTestId('season-board-note')).toHaveTextContent(
      'move since the season started',
    );
  });

  it('a finalised season that did not start from the group ranks has no Started column and says why', async () => {
    renderBoard(finalised(false), board([withInit(1, 2, 4, 'u1', 'Linh Tran')]));
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByText('Started')).toBeNull();
    expect(screen.getByTestId('season-board-note')).toHaveTextContent(
      'did not start from the group',
    );
  });

  it('a season that counted nothing has no board yet (not an error)', async () => {
    renderBoard(ongoing, board([], { rankedAt: null, sort: [], total: 0 }));
    expect(await screen.findByText('No board yet.')).toBeInTheDocument();
    expect(
      screen.getByText(/after the first ranking game of the season is counted/),
    ).toBeInTheDocument();
  });

  it('a season that has not started reads nothing', () => {
    const { get } = renderBoard(makeSeason({ id: 4, status: 'SCHEDULED' }), board());
    expect(screen.getByText('The board appears after the season starts.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalledWith(URL_BOARD, expect.anything());
  });

  it('CLIENT-SESSION-71: a sport whose schema says PARTNER opens the season board on Pairs', async () => {
    const get = renderBoard(ongoing, board(), false, PAIRS_SCHEMA).get;
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'true');
    expect(get).toHaveBeenCalledWith(
      URL_BOARD,
      expect.objectContaining({ params: expect.objectContaining({ kind: 'PARTNER' }) }),
    );
  });

  it('Build now is for an owner or admin of an open season only', async () => {
    renderBoard(ongoing, board(), true);
    await screen.findByTestId('leaderboard-board');
    expect(screen.getByRole('button', { name: /Build now/ })).toBeInTheDocument();
  });

  it('no Build now for a member, nor once the season is finalised', async () => {
    renderBoard(ongoing, board(), false);
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByRole('button', { name: /Build now/ })).toBeNull();
    vi.restoreAllMocks();
    renderBoard(finalised(true), board(), true);
    await waitFor(() => expect(screen.getAllByTestId('leaderboard-board')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: /Build now/ })).toBeNull();
  });

  it('Build now posts to the season, not the group', async () => {
    const user = userEvent.setup();
    renderBoard(ongoing, board(), true);
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue(
        ok({ rankedAt: '2026-12-02T01:00:00Z', nextRefreshAt: '2099-01-01T00:00:00Z' }) as never,
      );
    await user.click(await screen.findByRole('button', { name: /Build now/ }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/sessions/group/7/seasons/4/leaderboard/refresh'),
    );
  });

  it('the Pairs switch reads the pairs board of the season', async () => {
    const user = userEvent.setup();
    const { get } = renderBoard(ongoing, board());
    await screen.findByTestId('leaderboard-board');
    await user.click(screen.getByRole('button', { name: 'Pairs' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        URL_BOARD,
        expect.objectContaining({ params: expect.objectContaining({ kind: 'PARTNER' }) }),
      ),
    );
  });
});
