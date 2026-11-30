import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StatsPlayers } from './StatsPlayers';
import { StatsTable, type StatsRow } from './StatsTable';

const columns = ['games', 'wins', 'winRate', 'scoreDiff', 'sessions'];

function rows(): StatsRow[] {
  return [
    {
      key: 'a',
      who: <StatsPlayers players={[{ id: 'a', fullName: 'Linh Tran', avatarUrl: null }]} />,
      values: { games: 5, wins: 3, winRate: 0.6, scoreDiff: 12, sessions: 4 },
    },
    {
      key: 'b',
      who: <StatsPlayers players={[{ id: 'b', fullName: null, avatarUrl: null }]} />,
      values: { games: 0, wins: null, winRate: null, scoreDiff: -6, sessions: 1 },
    },
  ];
}

describe('StatsTable', () => {
  it("draws the sport's columns in order, labelled by the catalog, for a single player", () => {
    render(
      <StatsTable
        columns={columns}
        rows={rows()}
        subject="player"
        firstColumnLabel="Player"
        ariaLabel="Players"
      />,
    );
    const headers = within(screen.getByTestId('stats-table'))
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Player', 'Games', 'Won', 'Win rate', 'Pts +/-', 'Sessions']);
  });

  it('never shows the single-only Sessions stat for a pair or a partner (a combo)', () => {
    render(
      <StatsTable
        columns={columns}
        rows={rows()}
        subject="combo"
        firstColumnLabel="Partner"
        ariaLabel="Partners"
      />,
    );
    const headers = within(screen.getByTestId('stats-table'))
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).not.toContain('Sessions');
    expect(headers).toEqual(['Partner', 'Games', 'Won', 'Win rate', 'Pts +/-']);
    expect(within(screen.getByTestId('stats-cards')).queryByText('Sessions:')).toBeNull();
  });

  it('formats the values: a percentage, a signed difference, and a dash with its own accessible name for a null', () => {
    render(
      <StatsTable
        columns={columns}
        rows={rows()}
        subject="player"
        firstColumnLabel="Player"
        ariaLabel="Players"
      />,
    );
    const [first, second] = within(screen.getByTestId('stats-table')).getAllByRole('row').slice(1);
    expect(
      within(first)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['LTLinh Tran', '5', '3', '60%', '+12', '4']);
    expect(
      within(second)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toContain('-6');
    expect(within(second).getAllByLabelText('No value')).toHaveLength(2);
  });

  it('a card is one line of "Label: value" pairs, in the sport\'s column order', () => {
    render(
      <StatsTable
        columns={columns}
        rows={rows()}
        subject="player"
        firstColumnLabel="Player"
        ariaLabel="Players"
      />,
    );
    const [first] = within(screen.getByTestId('stats-cards')).getAllByRole('listitem');
    expect(first.querySelector('dl')).toHaveTextContent(
      'Games:5Won:3Win rate:60%Pts +/-:+12Sessions:4',
    );
    expect(
      Array.from(first.querySelectorAll('[data-stat]')).map((el) => el.getAttribute('data-stat')),
    ).toEqual(columns);
  });

  it('draws every row twice, once as a table row and once as a card, and a player with no name is a former player', () => {
    render(
      <StatsTable
        columns={columns}
        rows={rows()}
        subject="player"
        firstColumnLabel="Player"
        ariaLabel="Players"
      />,
    );
    expect(within(screen.getByTestId('stats-cards')).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByText('Former player')).toHaveLength(2);
  });

  // CLIENT-SESSION-65: a row that opens something
  describe('clickable rows', () => {
    function openable(onOpen: (key: string) => void): StatsRow[] {
      return rows().map((row) => ({
        ...row,
        onOpen: () => onOpen(row.key),
        openLabel: `Open ${row.key}`,
      }));
    }

    it('a table row opens once when its name button is clicked, and once when the row itself is clicked', async () => {
      const onOpen = vi.fn();
      render(
        <StatsTable
          columns={columns}
          rows={openable(onOpen)}
          subject="player"
          firstColumnLabel="Player"
          ariaLabel="Players"
        />,
      );
      const table = within(screen.getByTestId('stats-table'));
      await userEvent
        .setup()
        .click(table.getAllByRole('button', { hidden: true, name: 'Open a' })[0]);
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenLastCalledWith('a');
      await userEvent.setup().click(table.getAllByRole('row', { hidden: true })[2]);
      expect(onOpen).toHaveBeenCalledTimes(2);
      expect(onOpen).toHaveBeenLastCalledWith('b');
    });

    it('a card opens once when its name button is clicked (the card has no click handler of its own)', async () => {
      const onOpen = vi.fn();
      render(
        <StatsTable
          columns={columns}
          rows={openable(onOpen)}
          subject="player"
          firstColumnLabel="Player"
          ariaLabel="Players"
        />,
      );
      const cards = within(screen.getByTestId('stats-cards'));
      await userEvent.setup().click(cards.getByRole('button', { name: 'Open b' }));
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenLastCalledWith('b');
    });

    it('opens from the keyboard (Enter on the focused button) once', async () => {
      const onOpen = vi.fn();
      render(
        <StatsTable
          columns={columns}
          rows={openable(onOpen)}
          subject="player"
          firstColumnLabel="Player"
          ariaLabel="Players"
        />,
      );
      const button = within(screen.getByTestId('stats-cards')).getByRole('button', {
        name: 'Open a',
      });
      button.focus();
      await userEvent.setup().keyboard('{Enter}');
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('a row without onOpen has no button and is not a click target', () => {
      render(
        <StatsTable
          columns={columns}
          rows={rows()}
          subject="player"
          firstColumnLabel="Player"
          ariaLabel="Players"
        />,
      );
      expect(screen.queryAllByRole('button', { hidden: true })).toHaveLength(0);
    });
  });
});
