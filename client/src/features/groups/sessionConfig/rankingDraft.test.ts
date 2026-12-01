import { describe, expect, it } from 'vitest';
import {
  draftFromRule,
  draftToPayload,
  isRankingDirty,
  keysTakenElsewhere,
  parseMinGames,
  resetToSportRule,
  rankingOptions,
  rankingProblem,
  setSlotDir,
  setSlotKey,
} from './rankingDraft';

describe('rankingDraft', () => {
  it('four slots in priority order from a rule, empty slots DESC, "listed from" from a games >= condition', () => {
    const draft = draftFromRule(
      [
        { key: 'wins', dir: 'DESC' },
        { key: 'games', dir: 'ASC' },
      ],
      [{ key: 'games', op: '>=', value: 5 }],
    );
    expect(draft.slots).toEqual([
      { key: 'wins', dir: 'DESC' },
      { key: 'games', dir: 'ASC' },
      { key: null, dir: 'DESC' },
      { key: null, dir: 'DESC' },
    ]);
    expect(draft.minGames).toBe('5');
  });

  it('keeps conditions it does not edit and notes a weighted sum the slots cannot show', () => {
    const draft = draftFromRule(
      [
        { sum: { wins: 3, games: 1 }, dir: 'DESC' },
        { key: 'games', dir: 'DESC' },
      ],
      [{ key: 'wins', op: '>=', value: 2 }],
    );
    expect(draft.hadWeightedSum).toBe(true);
    expect(draft.slots[0]).toEqual({ key: 'games', dir: 'DESC' });
    expect(draftToPayload('SINGLE', draft).require).toEqual([{ key: 'wins', op: '>=', value: 2 }]);
  });

  it('a Pair ranking leaves out the single-only stats (sessions); a Single one has them all', () => {
    expect(rankingOptions('SINGLE', ['games', 'sessions'])).toEqual(['games', 'sessions']);
    expect(rankingOptions('PARTNER', ['games', 'sessions'])).toEqual(['games']);
  });

  it('a stat is taken by another slot, not by its own', () => {
    const draft = setSlotKey(setSlotKey(draftFromRule([], []), 0, 'wins'), 1, 'games');
    expect([...keysTakenElsewhere(draft, 0)]).toEqual(['games']);
    expect([...keysTakenElsewhere(draft, 2)].sort()).toEqual(['games', 'wins']);
  });

  it('the payload is the filled slots in order with their direction, and games >= N first when N is above 0', () => {
    let draft = draftFromRule([], []);
    draft = setSlotDir(setSlotKey(draft, 1, 'wins'), 1, 'ASC');
    draft = setSlotKey(draft, 3, 'games');
    draft = { ...draft, minGames: '5' };
    expect(draftToPayload('PARTNER', draft)).toEqual({
      kind: 'PARTNER',
      sort: [
        { key: 'wins', dir: 'ASC' },
        { key: 'games', dir: 'DESC' },
      ],
      require: [{ key: 'games', op: '>=', value: 5 }],
    });
  });

  it('no "listed from" (empty) sends no games condition', () => {
    const base = setSlotKey(draftFromRule([], []), 0, 'wins');
    expect(draftToPayload('SINGLE', { ...base, minGames: '' }).require).toEqual([]);
  });

  it('a save needs a key and a whole number', () => {
    const empty = draftFromRule([], []);
    expect(rankingProblem(empty)).toBe('NO_KEY');
    const one = setSlotKey(empty, 0, 'wins');
    expect(rankingProblem(one)).toBeNull();
    expect(rankingProblem({ ...one, minGames: 'five' })).toBe('MIN_GAMES_INVALID');
    expect(parseMinGames('')).toBeNull();
    expect(parseMinGames(' 12 ')).toBe(12);
    expect(parseMinGames('-1')).toBe('invalid');
    expect(parseMinGames('0')).toBe('invalid'); // above 0 (owner, 2026-12-01)
    expect(parseMinGames('00')).toBe('invalid');
    expect(parseMinGames('1')).toBe(1);
    expect(rankingProblem({ ...one, minGames: '0' })).toBe('MIN_GAMES_INVALID');
  });

  it('Reset to default marks the sport\x27s rule as applying: dirty, no problem to save, and it is nothing to send', () => {
    const start = draftFromRule([{ key: 'wins', dir: 'DESC' }], []);
    const reset = resetToSportRule(start);
    expect(reset.inherit).toBe(true);
    expect(isRankingDirty(reset, start)).toBe(true);
    expect(rankingProblem(reset)).toBeNull();
    expect(rankingProblem({ ...reset, slots: reset.slots.map((slot) => ({ ...slot, key: null })) })).toBeNull();
  });

  it('is dirty only when a key, a direction (of a filled slot) or the minimum changed', () => {
    const start = draftFromRule([{ key: 'wins', dir: 'DESC' }], []);
    expect(isRankingDirty(start, start)).toBe(false);
    expect(isRankingDirty(setSlotDir(start, 0, 'ASC'), start)).toBe(true);
    expect(isRankingDirty(setSlotDir(start, 2, 'ASC'), start)).toBe(false); // an empty slot's direction means nothing
    expect(isRankingDirty(setSlotKey(start, 1, 'games'), start)).toBe(true);
    expect(isRankingDirty({ ...start, minGames: '3' }, start)).toBe(true);
  });
});
