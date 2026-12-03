import { describe, expect, it } from 'vitest';
import { mostLostTo, mostWonAgainst, sumRecords } from './headToHeadTiles';
import { opponent, pair } from './headToHeadTestData';

const names = (items: { opponent: { fullName: string | null } }[]) =>
  items.map((item) => item.opponent.fullName);

describe('mostWonAgainst', () => {
  it('is null for nobody and for a player who never won', () => {
    expect(mostWonAgainst([])).toBeNull();
    expect(mostWonAgainst([opponent('a', 'A', 0, 3), opponent('b', 'B', 0, 1)])).toBeNull();
  });

  it('is the opponent with the most wins, not the one with the most games', () => {
    const list = [opponent('a', 'A', 2, 8), opponent('b', 'B', 5, 0), opponent('c', 'C', 3, 3)];
    expect(mostWonAgainst(list)?.opponent.fullName).toBe('B');
  });

  it('breaks a tie of wins by more games, then by the one listed first', () => {
    expect(
      mostWonAgainst([opponent('a', 'A', 3, 0), opponent('b', 'B', 3, 4), opponent('c', 'C', 3, 1)])
        ?.opponent.fullName,
    ).toBe('B');
    expect(
      mostWonAgainst([opponent('a', 'A', 3, 1), opponent('b', 'B', 3, 1)])?.opponent.fullName,
    ).toBe('A');
  });

  it('ignores opponents the player never beat even when they have the most games', () => {
    const list = [opponent('a', 'A', 0, 9), opponent('b', 'B', 1, 0)];
    expect(names([mostWonAgainst(list)!])).toEqual(['B']);
  });

  it('is independent of the draws', () => {
    expect(
      mostWonAgainst([opponent('a', 'A', 2, 0, 9), opponent('b', 'B', 3, 1, 0)])?.opponent.fullName,
    ).toBe('B');
  });
});

describe('mostLostTo', () => {
  it('is null for nobody and for a player who never lost', () => {
    expect(mostLostTo([])).toBeNull();
    expect(mostLostTo([opponent('a', 'A', 3, 0), opponent('b', 'B', 1, 0)])).toBeNull();
  });

  it('is the opponent with the most losses, not the one with the most games', () => {
    const list = [opponent('a', 'A', 7, 3), opponent('b', 'B', 2, 5), opponent('c', 'C', 3, 4)];
    expect(mostLostTo(list)?.opponent.fullName).toBe('B');
  });

  it('breaks a tie of losses by more games, then by the one listed first', () => {
    expect(
      mostLostTo([opponent('a', 'A', 1, 3), opponent('b', 'B', 4, 3), opponent('c', 'C', 0, 3)])
        ?.opponent.fullName,
    ).toBe('B');
    expect(
      mostLostTo([opponent('a', 'A', 1, 3), opponent('b', 'B', 1, 3)])?.opponent.fullName,
    ).toBe('A');
  });

  it('ignores opponents the player never lost to even when they have the most games', () => {
    const list = [opponent('a', 'A', 9, 0), opponent('b', 'B', 0, 1)];
    expect(names([mostLostTo(list)!])).toEqual(['B']);
  });
});

describe('sumRecords', () => {
  it('sums wins, losses and games across the entries', () => {
    const total = sumRecords([
      pair('a', 'A', 'b', 'B', 3, 2),
      pair('c', 'C', 'd', 'D', 2, 1),
      pair('e', 'E', 'f', 'F', 1, 2),
    ]);
    expect(total).toEqual({ wins: 6, losses: 5, draws: null, games: 11 });
  });

  it('keeps draws null when no entry has a draws number, and sums them when some do', () => {
    expect(sumRecords([opponent('a', 'A', 1, 1)]).draws).toBeNull();
    const withDraws = sumRecords([opponent('a', 'A', 1, 1, 2), opponent('b', 'B', 2, 0, 1)]);
    expect(withDraws).toEqual({ wins: 3, losses: 1, draws: 3, games: 7 });
  });

  it('is zero for nothing', () => {
    expect(sumRecords([])).toEqual({ wins: 0, losses: 0, draws: null, games: 0 });
  });
});
