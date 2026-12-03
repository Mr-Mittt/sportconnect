import { describe, expect, it } from 'vitest';
import { seasonAreaState } from './seasonAreaState';
import { makeFittingSeason } from './seasonTestData';

const base = {
  isManager: true,
  sessionStatus: 'SCHEDULED' as const,
  isLoading: false,
  isError: false,
};

describe('seasonAreaState', () => {
  it('an owner or admin of a session that is in the season gets Remove', () => {
    const season = makeFittingSeason({ inSeason: true });
    expect(seasonAreaState({ ...base, fitting: [season] })).toEqual({
      kind: 'manager',
      action: 'REMOVE',
      season,
    });
  });

  it('an AUTO season that took the session out offers Re-add; a MANUAL one that does not have it offers Add', () => {
    const auto = makeFittingSeason({ collectionMode: 'AUTO', inSeason: false });
    const manual = makeFittingSeason({ collectionMode: 'MANUAL', inSeason: false });
    expect(seasonAreaState({ ...base, fitting: [auto] })).toMatchObject({ action: 'READD' });
    expect(seasonAreaState({ ...base, fitting: [manual] })).toMatchObject({ action: 'ADD' });
  });

  it('no season fits: a disabled Add with the reason', () => {
    expect(seasonAreaState({ ...base, fitting: [] })).toEqual({
      kind: 'managerDisabled',
      reason: 'NO_SEASON',
    });
  });

  it('a draft and a cancelled session cannot be added, and the fitting read is not needed for them', () => {
    expect(seasonAreaState({ ...base, sessionStatus: 'PREPARING', fitting: undefined })).toEqual({
      kind: 'managerDisabled',
      reason: 'DRAFT',
    });
    expect(seasonAreaState({ ...base, sessionStatus: 'CANCELLED', fitting: undefined })).toEqual({
      kind: 'managerDisabled',
      reason: 'CANCELLED',
    });
    expect(
      seasonAreaState({
        ...base,
        isManager: false,
        sessionStatus: 'CANCELLED',
        fitting: undefined,
      }),
    ).toEqual({ kind: 'member', season: null });
  });

  it('a member sees the season only when the session is in it (linked, or will be linked)', () => {
    expect(
      seasonAreaState({
        ...base,
        isManager: false,
        fitting: [makeFittingSeason({ inSeason: true })],
      }),
    ).toEqual({ kind: 'member', season: makeFittingSeason({ inSeason: true }) });
    expect(
      seasonAreaState({
        ...base,
        isManager: false,
        fitting: [makeFittingSeason({ inSeason: false })],
      }),
    ).toEqual({ kind: 'member', season: null });
    expect(seasonAreaState({ ...base, isManager: false, fitting: [] })).toEqual({
      kind: 'member',
      season: null,
    });
  });

  it('is loading until the read answers, and an error says so', () => {
    expect(seasonAreaState({ ...base, fitting: undefined, isLoading: true })).toEqual({
      kind: 'loading',
    });
    expect(seasonAreaState({ ...base, fitting: undefined })).toEqual({ kind: 'loading' });
    expect(seasonAreaState({ ...base, fitting: undefined, isError: true })).toEqual({
      kind: 'error',
    });
  });
});
