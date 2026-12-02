import { describe, expect, it } from 'vitest';
import {
  draftFromSeason,
  draftToPayload,
  emptySeasonDraft,
  isSeasonDraftDirty,
  seasonProblem,
} from './seasonFormDraft';
import type { Season } from './types';

const defaults = { today: '2026-12-02', maxDays: 31 };
const valid = {
  ...emptySeasonDraft(),
  name: 'December',
  startDate: '2026-12-02',
  endDate: '2026-12-31',
};

describe('seasonFormDraft', () => {
  it('a valid draft has no problem; the server still checks overlap and the open-season limit', () => {
    expect(seasonProblem(valid, defaults)).toBeNull();
  });

  it('says what stops a save, in the order the form shows it', () => {
    expect(seasonProblem({ ...valid, name: '   ' }, defaults)).toBe('NAME_REQUIRED');
    expect(seasonProblem({ ...valid, startDate: '' }, defaults)).toBe('DATES_REQUIRED');
    expect(seasonProblem({ ...valid, endDate: '' }, defaults)).toBe('DATES_REQUIRED');
    expect(seasonProblem({ ...valid, startDate: '2026-12-01' }, defaults)).toBe('START_IN_PAST');
    expect(seasonProblem({ ...valid, endDate: '2026-12-01' }, defaults)).toBe('END_BEFORE_START');
    expect(seasonProblem({ ...valid, endDate: '2027-01-02' }, defaults)).toBe('TOO_LONG'); // 32 days
    expect(seasonProblem({ ...valid, endDate: '2027-01-01' }, defaults)).toBeNull(); // 31 days
  });

  it('starting today is allowed (the earliest start is today)', () => {
    expect(
      seasonProblem({ ...valid, startDate: defaults.today, endDate: defaults.today }, defaults),
    ).toBeNull();
  });

  it('the payload carries the trimmed name, the dates, the mode and the ranks flag, never the stat list or the rule', () => {
    expect(
      draftToPayload({
        ...valid,
        name: '  December  ',
        collectionMode: 'MANUAL',
        inheritRanks: true,
      }),
    ).toEqual({
      name: 'December',
      startDate: '2026-12-02',
      endDate: '2026-12-31',
      collectionMode: 'MANUAL',
      inheritRanks: true,
    });
  });

  it('an edit starts from the season and is dirty only when a field changed', () => {
    const season = {
      name: 'Autumn',
      startDate: '2026-12-05',
      endDate: '2026-12-20',
      collectionMode: 'AUTO',
      inheritRanks: false,
    } as Season;
    const start = draftFromSeason(season);
    expect(start).toEqual({
      name: 'Autumn',
      startDate: '2026-12-05',
      endDate: '2026-12-20',
      collectionMode: 'AUTO',
      inheritRanks: false,
    });
    expect(isSeasonDraftDirty(start, start)).toBe(false);
    expect(isSeasonDraftDirty({ ...start, name: 'Autumn ' }, start)).toBe(false); // trimmed
    expect(isSeasonDraftDirty({ ...start, endDate: '2026-12-21' }, start)).toBe(true);
    expect(isSeasonDraftDirty({ ...start, collectionMode: 'MANUAL' }, start)).toBe(true);
    expect(isSeasonDraftDirty({ ...start, inheritRanks: true }, start)).toBe(true);
  });
});
