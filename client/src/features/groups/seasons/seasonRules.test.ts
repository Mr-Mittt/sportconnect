import { describe, expect, it } from 'vitest';
import { canCancelSeason, canEditSeason, isFrozenSeason, isOpenSeason } from './seasonRules';

const future = new Date('2026-12-10T00:00:00Z').toISOString();
const past = new Date('2026-12-01T00:00:00Z').toISOString();
const now = new Date('2026-12-05T00:00:00Z');

describe('seasonRules', () => {
  it('an edit needs a SCHEDULED season whose start has not passed: the clock decides, not only the status', () => {
    expect(canEditSeason({ status: 'SCHEDULED', startAt: future }, now)).toBe(true);
    expect(canEditSeason({ status: 'SCHEDULED', startAt: past }, now)).toBe(false); // the status job has not moved it yet
    expect(canEditSeason({ status: 'ONGOING', startAt: future }, now)).toBe(false);
  });

  it('a season is cancellable from SCHEDULED or ONGOING only', () => {
    expect(canCancelSeason({ status: 'SCHEDULED' })).toBe(true);
    expect(canCancelSeason({ status: 'ONGOING' })).toBe(true);
    for (const status of ['COMPLETED', 'FINALISED', 'CANCELLED'] as const)
      expect(canCancelSeason({ status })).toBe(false);
  });

  it('the open seasons are SCHEDULED and ONGOING, the frozen ones FINALISED and CANCELLED', () => {
    expect(isOpenSeason({ status: 'SCHEDULED' })).toBe(true);
    expect(isOpenSeason({ status: 'COMPLETED' })).toBe(false);
    expect(isFrozenSeason({ status: 'FINALISED' })).toBe(true);
    expect(isFrozenSeason({ status: 'CANCELLED' })).toBe(true);
    expect(isFrozenSeason({ status: 'COMPLETED' })).toBe(false);
  });
});
