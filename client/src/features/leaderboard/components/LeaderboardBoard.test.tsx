import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/authStore';
import type { LeaderboardEntry, LeaderboardResponse } from '@/shared/types/leaderboard';
import { board, entry, TIED_ENTRIES } from '../leaderboardTestData';
import { LeaderboardBoard } from './LeaderboardBoard';

function renderBoard(
  data: LeaderboardResponse = board(),
  props: Partial<React.ComponentProps<typeof LeaderboardBoard>> = {},
) {
  const onLoadMore = vi.fn();
  render(
    <LeaderboardBoard
      board={data}
      entries={data.entries}
      hasNextPage={false}
      isFetchingNextPage={false}
      isPageError={false}
      onLoadMore={onLoadMore}
      {...props}
    />,
  );
  return { onLoadMore };
}

const cards = () => within(screen.getByTestId('board-cards'));

describe('LeaderboardBoard', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { id: 'u2' } as never });
  });
  afterEach(() => useAuthStore.setState({ user: null }));

  it('lists entries in order and shows equal entries with a shared rank (1, 1, 3)', () => {
    renderBoard();
    const items = cards().getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(Array.from(items).map((item) => item.querySelector('b')?.textContent)).toEqual([
      '1',
      '1',
      '3',
    ]);
  });

  it("draws only the stats of the board's sort list as columns, in that order, formatted", () => {
    renderBoard();
    const first = cards().getAllByRole('listitem')[0];
    expect(
      Array.from(first.querySelectorAll('[data-stat]')).map((n) => n.getAttribute('data-stat')),
    ).toEqual(['wins', 'games', 'winRate']);
    expect(first).toHaveTextContent('Won:10');
    expect(first).toHaveTextContent('Win rate:71%');
    const headers = within(screen.getByTestId('board-table'))
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual(['Rank', 'Player', 'Won', 'Games', 'Win rate']);
  });

  it('a weighted sum is one "Score" column', () => {
    renderBoard(
      board([entry(1, null, [['u1', 'Linh Tran']], [31, 14])], {
        sort: [
          { sum: { wins: 3, games: 1 }, dir: 'DESC' },
          { key: 'games', dir: 'DESC' },
        ],
      }),
    );
    const headers = within(screen.getByTestId('board-table'))
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual(['Rank', 'Player', 'Score', 'Games']);
  });

  it('shows the rank change, and nothing for an entry with no previous rank', () => {
    renderBoard();
    const items = cards().getAllByRole('listitem');
    expect(within(items[0]).getByTestId('rank-change')).toHaveAttribute('data-direction', 'up');
    expect(within(items[2]).queryByTestId('rank-change')).toBeNull();
  });

  it("marks the signed-in user's row with (You) and tints it", () => {
    renderBoard();
    const items = cards().getAllByRole('listitem');
    expect(items[1]).toHaveAttribute('data-me', 'true');
    expect(items[1]).toHaveTextContent('Bao Nguyen(You)');
    expect(items[0]).not.toHaveAttribute('data-me');
    expect(items[0]).not.toHaveTextContent('(You)');
  });

  it('a pair board shows two names per entry and says Pair', () => {
    renderBoard(
      board(
        [
          entry(1, 1, [
            ['u2', 'Bao Nguyen'],
            ['u9', 'An Pham'],
          ]),
        ],
        {},
        'PARTNER',
      ),
    );
    expect(
      within(screen.getByTestId('board-table')).getByRole('columnheader', { name: 'Pair' }),
    ).toBeInTheDocument();
    expect(
      cards()
        .getAllByTestId('board-player-name')
        .map((n) => n.textContent),
    ).toEqual(['Bao Nguyen(You)', 'An Pham']);
  });

  it('pins my row under the loaded entries, after a separator, when I am not on the loaded pages', () => {
    const me: LeaderboardEntry = entry(37, 41, [['u2', 'Bao Nguyen']], [4, 12, 0.333]);
    renderBoard(board(TIED_ENTRIES.slice(0, 1), { me }));
    const items = cards().getAllByRole('listitem');
    expect(items).toHaveLength(2); // the loaded entry and the pinned row (the separator is not an item)
    expect(cards().getByRole('separator', { name: 'Your place' })).toBeInTheDocument();
    expect(items[1]).toHaveAttribute('data-me', 'true');
    expect(items[1]).toHaveTextContent('37');
  });

  it('does not pin my row when it is already among the loaded entries', () => {
    renderBoard(board(TIED_ENTRIES, { me: TIED_ENTRIES[1] }));
    expect(screen.queryByRole('separator')).toBeNull();
    expect(cards().getAllByRole('listitem')).toHaveLength(3);
  });

  it('Load more asks for the next page; a failed page keeps the rows and says so', async () => {
    const { onLoadMore } = renderBoard(board(), { hasNextPage: true, isPageError: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load more. Try again.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(cards().getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows a dash, never a zero, for a value the board has none of', () => {
    renderBoard(board([entry(1, null, [['u1', 'Linh Tran']], [10, null, null])]));
    expect(within(cards().getAllByRole('listitem')[0]).getAllByLabelText('No value')).toHaveLength(
      2,
    );
  });

  // owner, 2026-12-01
  it('the first three places carry gold, silver and bronze medals (a tie for first: two gold, then bronze at 3)', () => {
    renderBoard();
    const medals = cards()
      .getAllByRole('listitem')
      .map(
        (item) => item.querySelector('[data-testid="medal"]')?.getAttribute('data-medal') ?? null,
      );
    expect(medals).toEqual(['gold', 'gold', 'bronze']);
  });

  it('a card has the rank and the players on one line, the numbers under them', () => {
    renderBoard();
    const first = cards().getAllByRole('listitem')[0];
    const line = first.firstElementChild as HTMLElement;
    expect(line).toHaveClass('flex', 'items-center');
    expect(line.querySelector('[data-testid="rank-badge"]')).not.toBeNull();
    expect(line.querySelector('[data-testid="board-players"]')).not.toBeNull();
    expect(first.querySelector('dl')).not.toBeNull();
  });

  // owner, 2026-12-01: what follows the rank column starts at one x
  it('a card: the medal (or, without one, the first avatar) and the stat line under it start at the same left edge class', () => {
    renderBoard();
    const [gold, , ,] = cards().getAllByRole('listitem');
    const line = gold.firstElementChild as HTMLElement;
    const side = line.lastElementChild as HTMLElement;
    expect(side.querySelector('[data-testid="medal"]')).not.toBeNull();
    // the stat line is indented by the rank column plus the gap: one `pl-9`
    expect(gold.querySelector('dl')).toHaveClass('pl-9');
  });

  it('an entry without a medal has no medal space: its first avatar is the first thing after the rank', () => {
    renderBoard(board([entry(4, null, [['u9', 'Hoa Vu']])]));
    const line = cards().getAllByRole('listitem')[0].firstElementChild as HTMLElement;
    const side = line.lastElementChild as HTMLElement;
    expect(side.querySelector('[data-testid="medal"]')).toBeNull();
    expect(side.firstElementChild).toHaveAttribute('data-testid', 'board-players');
  });

  it('marks my row (You) whatever the case of the id the server sends', () => {
    useAuthStore.setState({ user: { id: 'U2' } as never });
    renderBoard();
    expect(cards().getAllByRole('listitem')[1]).toHaveTextContent('Bao Nguyen(You)');
  });
});
