import { describe, expect, it } from 'vitest';
import {
  canToggleStat,
  draftForSportDefault,
  draftFromEffective,
  draftToConfig,
  isDraftDirty,
  isSportDefault,
  setStat,
} from './statsListDraft';
import type { EffectiveStatsConfig } from './types';

const effective: EffectiveStatsConfig = {
  columns: ['wins', 'games', 'sessions'],
  config: { sessions: { when: ['joined'], combine: 'OR' } },
  off: { losses: 'NOT_IN_LIST', scoreAgainst: 'SPORT_DISABLED', scoreDiff: 'OPERAND_DISABLED' },
};

describe('statsListDraft', () => {
  it('starts as what is in force, in the catalog order (games before wins) with the sessions defaults', () => {
    const draft = draftFromEffective(effective);
    expect(draft.columns).toEqual(['games', 'wins', 'sessions']);
    expect(draft.sessions).toEqual({ when: ['joined'], combine: 'OR' });
  });

  it('is clean until a stat or (while sessions is on) a sessions option changes', () => {
    const draft = draftFromEffective(effective);
    expect(isDraftDirty(draft, effective)).toBe(false);
    expect(isDraftDirty(setStat(draft, 'losses', true), effective)).toBe(true);
    expect(
      isDraftDirty({ ...draft, sessions: { ...draft.sessions, combine: 'AND' } }, effective),
    ).toBe(true);
  });

  it('a sessions option change is not a change once sessions is off', () => {
    const off = setStat(draftFromEffective(effective), 'sessions', false);
    const base = { ...effective, columns: ['wins', 'games'] };
    expect(
      isDraftDirty({ ...off, sessions: { when: ['atLeast1Game'], combine: 'AND' } }, base),
    ).toBe(false);
  });

  it('turning a stat on puts it in the catalog order, turning it off removes it', () => {
    const draft = setStat(draftFromEffective(effective), 'losses', true);
    expect(draft.columns).toEqual(['games', 'wins', 'losses', 'sessions']);
    expect(setStat(draft, 'wins', false).columns).toEqual(['games', 'losses', 'sessions']);
  });

  it('the config to send has the whole columns list, and the sessions options only while sessions is on', () => {
    const draft = draftFromEffective(effective);
    expect(draftToConfig(draft)).toEqual({
      columns: ['games', 'wins', 'sessions'],
      config: { sessions: { when: ['joined'], combine: 'OR' } },
    });
    expect(draftToConfig(setStat(draft, 'sessions', false))).toEqual({
      columns: ['games', 'wins'],
    });
  });

  it('a stat the sport (or an operand) turned off cannot be switched; a listed or unlisted one can', () => {
    expect(canToggleStat('scoreAgainst', effective)).toBe(false);
    expect(canToggleStat('scoreDiff', effective)).toBe(false);
    expect(canToggleStat('losses', effective)).toBe(true);
    expect(canToggleStat('wins', effective)).toBe(true);
  });

  it('missing or unusable sessions options fall back to the server defaults (joined, OR)', () => {
    const draft = draftFromEffective({ ...effective, config: { sessions: { when: [] } } });
    expect(draft.sessions).toEqual({ when: ['joined'], combine: 'OR' });
  });

  it('the sport default is the sport\x27s columns in catalog order, without the stats it or an operand turned off', () => {
    const d = draftForSportDefault(['wins', 'games', 'scoreAgainst', 'scoreDiff', 'losses'], effective);
    expect(d.columns).toEqual(['games', 'wins', 'losses']);
    expect(d.sessions).toEqual({ when: ['joined'], combine: 'OR' });
  });

  it('a draft is the sport default only with the same columns (and, with sessions on, the same options)', () => {
    const def = draftForSportDefault(['games', 'wins', 'sessions'], effective);
    expect(isSportDefault(def, def)).toBe(true);
    expect(isSportDefault(setStat(def, 'losses', true), def)).toBe(false);
    expect(isSportDefault({ ...def, sessions: { when: ['joined'], combine: 'AND' } }, def)).toBe(false);
    const noSessions = draftForSportDefault(['games', 'wins'], effective);
    expect(isSportDefault({ ...noSessions, sessions: { when: ['atLeast1Game'], combine: 'AND' } }, noSessions)).toBe(true);
  });
});
