import { describe, expect, it } from 'vitest';
import { hasPairBoard, scoreboardColumns } from './useSportHasPairBoard';

const doc = (groupBy: unknown) => ({ record: { scoreboard: { groupBy } } });

describe('hasPairBoard', () => {
  it('is true when the first usable groupBy entry is PARTNER (badminton)', () => {
    expect(hasPairBoard(doc([{ by: 'PARTNER' }]))).toBe(true);
  });
  it('is false for a TEAM sport (football), for none, and for a sport without a schema', () => {
    expect(hasPairBoard(doc([{ by: 'TEAM', size: 2 }]))).toBe(false);
    expect(hasPairBoard(doc(undefined))).toBe(false);
    expect(hasPairBoard(null)).toBe(false);
    expect(hasPairBoard(undefined)).toBe(false);
    expect(hasPairBoard({ record: {} })).toBe(false);
  });
  it('the first usable entry counts: TEAM before PARTNER is no pair board; an unusable first entry is skipped', () => {
    expect(hasPairBoard(doc([{ by: 'TEAM' }, { by: 'PARTNER' }]))).toBe(false);
    expect(hasPairBoard(doc([null, { by: 'PARTNER' }]))).toBe(true);
  });

  it('scoreboardColumns reads the sport\x27s own list of stats, or null when there is none', () => {
    expect(scoreboardColumns({ record: { scoreboard: { columns: ['games', 3, 'wins'] } } })).toEqual(['games', 'wins']);
    expect(scoreboardColumns({ record: { scoreboard: {} } })).toBeNull();
    expect(scoreboardColumns(null)).toBeNull();
  });
});
