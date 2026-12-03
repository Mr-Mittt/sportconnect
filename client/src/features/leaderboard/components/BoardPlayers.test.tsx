import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardPlayers } from './BoardPlayers';

const linh = { id: 'u1', fullName: 'Linh Tran', avatarUrl: null };
const bao = { id: 'u2', fullName: 'Bao Nguyen', avatarUrl: null };

describe('BoardPlayers', () => {
  it('a single player is one name', () => {
    render(<BoardPlayers players={[linh]} />);
    expect(screen.getAllByTestId('board-player-name').map((n) => n.textContent)).toEqual([
      'Linh Tran',
    ]);
  });

  it('a pair is "avatar name - avatar name" on one line: two names and a dash between, each with its own avatar', () => {
    const { container } = render(<BoardPlayers players={[linh, bao]} />);
    expect(screen.getAllByTestId('board-player-name').map((n) => n.textContent)).toEqual([
      'Linh Tran',
      'Bao Nguyen',
    ]);
    expect(screen.getByTestId('board-players').textContent).toContain('-');
    // each player has an avatar of their own (the initials stand in when there is no picture)
    expect(container.textContent).toContain('LT');
    expect(container.textContent).toContain('BN');
    expect(screen.getByTestId('board-players')).toHaveClass('flex', 'items-center');
    expect(screen.getByTestId('board-players')).not.toHaveClass('flex-wrap');
  });

  it('marks only the signed-in player with (You), in a pair too', () => {
    render(<BoardPlayers players={[linh, bao]} meId="u2" />);
    const names = screen.getAllByTestId('board-player-name');
    expect(names[0]).not.toHaveTextContent('(You)');
    expect(names[1]).toHaveTextContent('Bao Nguyen(You)');
  });

  it('names an unknown player "Former player", and truncates long names instead of wrapping', () => {
    render(<BoardPlayers players={[{ id: 'x', fullName: null, avatarUrl: null }]} />);
    const name = screen.getByTestId('board-player-name');
    expect(name).toHaveTextContent('Former player');
    expect(name).toHaveClass('truncate');
  });
});
