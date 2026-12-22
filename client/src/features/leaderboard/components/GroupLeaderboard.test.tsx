import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { board, entry, PAIRS_SCHEMA, TIED_ENTRIES } from '../leaderboardTestData';
import { GroupLeaderboard } from './GroupLeaderboard';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });

function route(options: { single?: unknown; partner?: unknown; schema?: unknown } = {}) {
  return vi
    .spyOn(apiClient, 'get')
    .mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/sessions/group/7/leaderboard') {
        if (config?.params?.kind === 'PARTNER')
          return ok(
            options.partner ??
              board(
                [
                  entry(1, 1, [
                    ['a', 'Ann'],
                    ['b', 'Bea'],
                  ]),
                ],
                {},
                'PARTNER',
              ),
          );
        if (options.single instanceof Error) throw options.single;
        return ok(options.single ?? board());
      }
      if (url === '/users/me') return ok({ id: 'me', countryId: null, regionId: null });
      if (url === '/sports/1/result-schema') return ok(options.schema ?? null);
    if (url === '/sessions/group/7/leaderboard/rules') return ok([]);
      throw new Error('unexpected ' + url);
    });
}

function renderBoard(props: Partial<React.ComponentProps<typeof GroupLeaderboard>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GroupLeaderboard groupId={7} sportId={1} canBuild={false} groupOff={false} {...props} />
    </QueryClientProvider>,
  );
}

describe('GroupLeaderboard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows when the board was built, the board and the note about equal ranks', async () => {
    route();
    renderBoard();
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(screen.getByTestId('board-ranked-line')).toHaveTextContent(
      /^Ranked .* · built every night$/,
    );
    expect(screen.getByText(/Equal entries share a rank/)).toBeInTheDocument();
  });

  it('CLIENT-SESSION-82: while the group reset is recounted the board is replaced by a notice with Refresh, and Build now is off', async () => {
    const get = route({ single: board([], { resetState: 'PENDING' }) });
    renderBoard({ canBuild: true });
    expect(await screen.findByTestId('reset-pending-notice')).toHaveTextContent('Rebuilding the numbers');
    expect(screen.queryByTestId('leaderboard-board')).toBeNull();
    expect(screen.queryByText('No board yet.')).toBeNull();
    expect(screen.queryByTestId('counting-from')).toBeNull();
    expect(screen.getByRole('button', { name: 'Build now' })).toBeDisabled();

    const before = get.mock.calls.filter(([url]) => url === '/sessions/group/7/leaderboard').length;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() =>
      expect(get.mock.calls.filter(([url]) => url === '/sessions/group/7/leaderboard').length).toBeGreaterThan(before),
    );
  });

  it('CLIENT-SESSION-82: FAILED reads the same as PENDING (the server retries by itself)', async () => {
    route({ single: board([], { resetState: 'FAILED' }) });
    renderBoard();
    expect(await screen.findByTestId('reset-pending-notice')).toBeInTheDocument();
  });

  it('CLIENT-SESSION-82: a ready board with a reset date says "Counting from"; without one it says nothing', async () => {
    route({ single: board([], { resetState: 'READY' }) });
    renderBoard({ resetDate: '2026-12-10', canBuild: true });
    expect(await screen.findByTestId('counting-from')).toHaveTextContent('Counting from Dec 10, 2026');
    expect(screen.getByRole('button', { name: 'Build now' })).toBeEnabled();
  });

  it('a board never built (null rankedAt) is "No board yet", not an error', async () => {
    route({ single: board([], { sort: [], rankedAt: null }) });
    renderBoard();
    expect(await screen.findByText('No board yet.')).toBeInTheDocument();
    expect(screen.getByTestId('board-ranked-line')).toHaveTextContent('Not ranked yet');
    expect(screen.queryByTestId('leaderboard-board')).toBeNull();
  });

  it('CLIENT-SESSION-71: a sport whose schema says PARTNER opens on the Pairs board, and the pills still switch back', async () => {
    const get = route({ schema: PAIRS_SCHEMA });
    renderBoard();
    expect(await screen.findByTestId('leaderboard-board')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'true');
    // the board waited for the schema: Single was never read
    expect(get).not.toHaveBeenCalledWith(
      '/sessions/group/7/leaderboard',
      expect.objectContaining({ params: expect.objectContaining({ kind: 'SINGLE' }) }),
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Players' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/sessions/group/7/leaderboard',
        expect.objectContaining({ params: expect.objectContaining({ kind: 'SINGLE' }) }),
      ),
    );
  });

  it('a sport with no setting opens on Single', async () => {
    route();
    renderBoard();
    await screen.findByTestId('leaderboard-board');
    expect(screen.getByRole('button', { name: 'Players' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches to the pairs board', async () => {
    const get = route();
    renderBoard();
    await screen.findByTestId('leaderboard-board');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pairs' }));
    await waitFor(() =>
      expect(within(screen.getByTestId('board-cards')).getByText(/Ann/)).toBeInTheDocument(),
    );
    expect(get).toHaveBeenCalledWith(
      '/sessions/group/7/leaderboard',
      expect.objectContaining({ params: expect.objectContaining({ kind: 'PARTNER' }) }),
    );
    expect(screen.getByRole('button', { name: 'Pairs' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('Build now is for an owner or admin only', async () => {
    route();
    renderBoard({ canBuild: false });
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByRole('button', { name: 'Build now' })).toBeNull();
  });

  it('an owner or admin sees Build now', async () => {
    route();
    renderBoard({ canBuild: true });
    expect(await screen.findByRole('button', { name: 'Build now' })).toBeEnabled();
  });

  it("while the group's switch is off the last board stays, a note says it is not updated, and there is no Build now", async () => {
    route();
    renderBoard({ canBuild: true, groupOff: true });
    await screen.findByTestId('leaderboard-board');
    expect(
      screen.getByText(/Statistics are off for this group\. The board below is the last one built/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Build now' })).toBeNull();
  });

  it('a refusal shows the coded text with a retry', async () => {
    route({
      single: Object.assign(new Error('x'), {
        isAxiosError: true,
        response: {
          status: 403,
          data: { message: 'x', errorCode: 'SESSION_GROUP_MEMBER_REQUIRED' },
        },
      }),
    });
    renderBoard();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only members of this group can do that.',
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offers the wider boards when the group has a sport, and not when it has none', async () => {
    route();
    renderBoard({ sportId: 1 });
    expect(await screen.findByRole('button', { name: /Wider boards/ })).toBeInTheDocument();
  });

  it('has no wider-boards link for a group with no sport', async () => {
    route();
    renderBoard({ sportId: null });
    await screen.findByTestId('leaderboard-board');
    expect(screen.queryByRole('button', { name: /Wider boards/ })).toBeNull();
    void TIED_ENTRIES;
  });

  // CLIENT-SESSION-62: the Ranking rule popup and its Change
  it('the Ranking rule popup is there for everyone; Change only for an owner or admin, and it names the board kind', async () => {
    const onChangeRanking = vi.fn();
    route();
    renderBoard({ canBuild: false, onChangeRanking });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ranking rule' }));
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('an owner or admin: Change calls onChangeRanking with the kind shown (Single, then Pairs)', async () => {
    const onChangeRanking = vi.fn();
    route();
    renderBoard({ canBuild: true, onChangeRanking });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Ranking rule' }));
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChangeRanking).toHaveBeenLastCalledWith('SINGLE');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Pairs' }));
    await user.click(await screen.findByRole('button', { name: 'Ranking rule' }));
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChangeRanking).toHaveBeenLastCalledWith('PARTNER');
  });
});
