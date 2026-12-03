import { describe, expect, it } from 'vitest';
import { leaderboardKindOf } from './boardKind';
import { PAIRS_SCHEMA } from './leaderboardTestData';

const withBoard = (leaderboard: unknown, groupBy: unknown = [{ by: 'PARTNER' }]) => ({
  record: { leaderboard, scoreboard: { columns: ['games', 'wins'], groupBy } },
});

describe('leaderboardKindOf (record.leaderboard of a sport)', () => {
  it('is Pairs when the schema says PARTNER and the sport has a pair board', () => {
    expect(leaderboardKindOf(PAIRS_SCHEMA)).toBe('PARTNER');
    expect(leaderboardKindOf(withBoard('PARTNER'))).toBe('PARTNER');
  });

  it('is Single when it says SINGLE', () => {
    expect(leaderboardKindOf(withBoard('SINGLE'))).toBe('SINGLE');
  });

  it('falls back to Single: no key, an unknown value, a wrong case, a wrong type', () => {
    expect(leaderboardKindOf(withBoard(undefined))).toBe('SINGLE');
    expect(leaderboardKindOf(withBoard('TEAM'))).toBe('SINGLE');
    expect(leaderboardKindOf(withBoard('partner'))).toBe('SINGLE');
    expect(leaderboardKindOf(withBoard(true))).toBe('SINGLE');
  });

  it('falls back to Single when PARTNER names a board the sport does not have', () => {
    expect(leaderboardKindOf(withBoard('PARTNER', [{ by: 'TEAM', size: 5 }]))).toBe('SINGLE');
    expect(leaderboardKindOf(withBoard('PARTNER', []))).toBe('SINGLE');
    expect(leaderboardKindOf({ record: { leaderboard: 'PARTNER' } })).toBe('SINGLE');
  });

  it('falls back to Single with no schema at all', () => {
    expect(leaderboardKindOf(null)).toBe('SINGLE');
    expect(leaderboardKindOf(undefined)).toBe('SINGLE');
    expect(leaderboardKindOf({})).toBe('SINGLE');
    expect(leaderboardKindOf({ record: 'nope' })).toBe('SINGLE');
  });
});
