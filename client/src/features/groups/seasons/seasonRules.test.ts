import { makeSeasonSession } from './seasonTestData';
import { describe, expect, it } from 'vitest';
import { canCancelSeason, canEditSeason, isFrozenSeason, isOpenSeason, canChangeSessions, canFinaliseSeason, unfinishedSessions } from './seasonRules';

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

  it('Finalise now is for a COMPLETED season only', () => {
    expect(canFinaliseSeason({ status: 'COMPLETED' })).toBe(true);
    for (const status of ['SCHEDULED', 'ONGOING', 'FINALISED', 'CANCELLED'] as const) {
      expect(canFinaliseSeason({ status })).toBe(false);
    }
  });

  it('the sessions of a season can change until it is finalised or cancelled', () => {
    for (const status of ['SCHEDULED', 'ONGOING', 'COMPLETED'] as const) {
      expect(canChangeSessions({ status })).toBe(true);
    }
    expect(canChangeSessions({ status: 'FINALISED' })).toBe(false);
    expect(canChangeSessions({ status: 'CANCELLED' })).toBe(false);
  });

  it('the unfinished sessions are the scheduled and the ongoing ones', () => {
    const sessions = [
      makeSeasonSession({ sessionId: 1, status: 'COMPLETED' }),
      makeSeasonSession({ sessionId: 2, status: 'SCHEDULED' }),
      makeSeasonSession({ sessionId: 3, status: 'ONGOING' }),
      makeSeasonSession({ sessionId: 4, status: 'CANCELLED' }),
    ];
    expect(unfinishedSessions(sessions).map((session) => session.sessionId)).toEqual([2, 3]);
  });
});
