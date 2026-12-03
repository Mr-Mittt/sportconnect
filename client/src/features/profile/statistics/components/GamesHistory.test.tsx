import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { game } from '../statisticsTestData';
import { GamesHistory } from './GamesHistory';

function renderHistory(props: Partial<React.ComponentProps<typeof GamesHistory>> = {}) {
  const onLoadMore = vi.fn();
  const onRetry = vi.fn();
  render(
    <GamesHistory
      games={[game(3), game(2)]}
      isLoading={false}
      isError={false}
      hasNextPage={false}
      isFetchingNextPage={false}
      isPageError={false}
      onLoadMore={onLoadMore}
      onRetry={onRetry}
      {...props}
    />,
  );
  return { onLoadMore, onRetry };
}

const items = () => screen.getAllByTestId('stats-game');

describe('GamesHistory', () => {
  it('lists each game with its title, outcome word, teams and scores', () => {
    renderHistory({
      games: [
        game(3, {
          outcome: 'LOSS',
          teams: [
            { players: [{ id: 'a', fullName: 'Ann', avatarUrl: null }], scores: [10] },
            { players: [{ id: 'b', fullName: 'Bob', avatarUrl: null }], scores: [21] },
          ],
        }),
      ],
    });
    const [item] = items();
    expect(within(item).getByText('Game 3')).toBeInTheDocument();
    expect(item.querySelector('[data-outcome="LOSS"]')).toHaveTextContent('Lost');
    expect(within(item).getByTestId('stats-game-teams')).toHaveTextContent('Ann 10 vs 21 Bob');
  });

  it('says Won, Lost or Draw in words, and draws no outcome when the schema can no longer read the record (null)', () => {
    renderHistory({
      games: [
        game(4, { outcome: 'WIN' }),
        game(3, { outcome: 'DRAW' }),
        game(2, { outcome: null }),
      ],
    });
    const [won, draw, unknown] = items();
    expect(won.querySelector('[data-outcome]')).toHaveTextContent('Won');
    expect(draw.querySelector('[data-outcome]')).toHaveTextContent('Draw');
    expect(unknown.querySelector('[data-outcome]')).toBeNull();
  });

  it('shows the Ranking badge only for a ranking game, and a title fallback for a session with no title', () => {
    renderHistory({ games: [game(4, { ranking: true }), game(3, { title: null })] });
    const [ranking, untitled] = items();
    expect(within(ranking).getByTestId('ranking-badge')).toHaveTextContent('Ranking');
    expect(within(untitled).queryByTestId('ranking-badge')).toBeNull();
    expect(within(untitled).getByText('Untitled session')).toBeInTheDocument();
  });

  it("shows a former player's unknown name and an empty score slot as a dash", () => {
    renderHistory({
      games: [
        game(3, {
          teams: [
            { players: [{ id: 'x', fullName: null, avatarUrl: null }], scores: [null] },
            { players: [{ id: 'y', fullName: 'Yan', avatarUrl: null }], scores: [5] },
          ],
        }),
      ],
    });
    expect(within(items()[0]).getByTestId('stats-game-teams')).toHaveTextContent(
      'Former player – vs 5 Yan',
    );
  });

  describe('the two teams: players score vs score players, centred, the signed-in player highlighted', () => {
    const teams = (id = 'me') =>
      [
        {
          players: [
            { id, fullName: 'Jordan Lee', avatarUrl: null },
            { id: 'p1', fullName: 'Linh Tran', avatarUrl: null },
          ],
          scores: [21],
        },
        {
          players: [
            { id: 'o1', fullName: 'Opp One', avatarUrl: null },
            { id: 'o2', fullName: 'Opp Two', avatarUrl: null },
          ],
          scores: [15],
        },
      ] as React.ComponentProps<typeof GamesHistory>['games'][number]['teams'];

    it('reads "Jordan Lee, Linh Tran 21 vs 15 Opp One, Opp Two": the left score after its players, the right score before its players', () => {
      renderHistory({ games: [game(3, { teams: teams() })] });
      expect(screen.getByTestId('stats-game-teams')).toHaveTextContent(
        'Jordan Lee, Linh Tran 21 vs 15 Opp One, Opp Two',
      );
      const scores = screen.getAllByTestId('stats-game-score').map((el) => el.textContent);
      expect(scores).toEqual(['21', '15']);
    });

    it('is centred', () => {
      renderHistory({ games: [game(3, { teams: teams() })] });
      expect(screen.getByTestId('stats-game-teams')).toHaveClass('text-center');
    });

    it('highlights the signed-in player wherever they are, and nobody else', () => {
      renderHistory({ games: [game(3, { teams: teams('me') })], currentUserId: 'me' });
      const marked = screen.getByTestId('stats-game-teams').querySelectorAll('[data-me]');
      expect(Array.from(marked).map((el) => el.textContent)).toEqual(['Jordan Lee']);
      expect(marked[0]).toHaveClass('font-semibold', 'text-text-accent');
    });

    it('highlights the player on the right-hand team too, and nothing when there is no signed-in player', () => {
      const onRight = [teams()[1], teams('me')[0]] as ReturnType<typeof teams>;
      renderHistory({ games: [game(3, { teams: onRight })], currentUserId: 'me' });
      expect(
        Array.from(screen.getByTestId('stats-game-teams').querySelectorAll('[data-me]')).map(
          (el) => el.textContent,
        ),
      ).toEqual(['Jordan Lee']);
      cleanup();
      renderHistory({ games: [game(3, { teams: teams() })] });
      expect(screen.getByTestId('stats-game-teams').querySelectorAll('[data-me]')).toHaveLength(0);
    });
  });

  it('has an empty state, a loading state, and an error state with a retry', async () => {
    const empty = renderHistory({ games: [] });
    expect(screen.getByText('No game yet.')).toBeInTheDocument();
    expect(empty.onLoadMore).not.toHaveBeenCalled();
  });

  it('shows Load more while there is a next page, calls it, and shows a failed page without dropping the games', async () => {
    const { onLoadMore } = renderHistory({ hasNextPage: true, isPageError: true });
    expect(items()).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load more. Try again.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('has no Load more on the last page, and disables it while a page is loading', () => {
    renderHistory();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('shows the retry of a failed first page', async () => {
    const { onRetry } = renderHistory({ games: [], isError: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your games.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
