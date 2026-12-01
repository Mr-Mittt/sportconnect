import { describe, expect, it } from 'vitest';
import { boardColumns } from './boardColumns';

describe('boardColumns', () => {
  it('is the sort list, in order: a stat key per key item', () => {
    expect(
      boardColumns([
        { key: 'wins', dir: 'DESC' },
        { key: 'winRate', dir: 'DESC' },
      ]),
    ).toEqual([
      { id: 'key-wins', statKey: 'wins' },
      { id: 'key-winRate', statKey: 'winRate' },
    ]);
  });

  it('a weighted sum has no stat key (it is a "Score" column) and keeps its position', () => {
    expect(
      boardColumns([
        { sum: { wins: 3, games: 1 }, dir: 'DESC' },
        { key: 'games', dir: 'ASC' },
      ]),
    ).toEqual([
      { id: 'sum-0', statKey: null },
      { id: 'key-games', statKey: 'games' },
    ]);
  });

  it('is empty for a board never built', () => {
    expect(boardColumns([])).toEqual([]);
  });
});
