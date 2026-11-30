import { describe, expect, it } from 'vitest';
import { formatShortDate, formatStatValue, formatUpdatedAt, NO_VALUE } from './statsFormat';

describe('formatStatValue', () => {
  it('shows a dash for a missing value, never a zero', () => {
    expect(formatStatValue('games', null)).toBe(NO_VALUE);
    expect(formatStatValue('winRate', undefined)).toBe(NO_VALUE);
    expect(formatStatValue('wins', Number.NaN)).toBe(NO_VALUE);
    expect(formatStatValue('games', 0)).toBe('0');
  });

  it('shows the win rate (a ratio from the server) as a rounded percentage', () => {
    expect(formatStatValue('winRate', 2 / 3)).toBe('67%');
    expect(formatStatValue('winRate', 0.5)).toBe('50%');
    expect(formatStatValue('winRate', 1)).toBe('100%');
    expect(formatStatValue('winRate', 0)).toBe('0%');
  });

  it('signs the differences: + for a gain, - for a loss, plain 0', () => {
    expect(formatStatValue('winDiff', 3)).toBe('+3');
    expect(formatStatValue('scoreDiff', -6)).toBe('-6');
    expect(formatStatValue('scoreDiff', 0)).toBe('0');
    expect(formatStatValue('scoreDiff', 2.25)).toBe('+2.3');
  });

  it('shows a count as an integer and a fraction rounded to one decimal', () => {
    expect(formatStatValue('games', 8)).toBe('8');
    expect(formatStatValue('scoreFor', 52)).toBe('52');
    expect(formatStatValue('scoreFor', 10.26)).toBe('10.3');
  });
});

describe('dates', () => {
  it('formats a game date and an update time, and a dash for an unreadable one', () => {
    expect(formatShortDate('2026-11-20T10:00:00Z', 'en')).toMatch(/20/);
    expect(formatUpdatedAt('2026-11-24T05:31:00Z', 'en')).toMatch(/Nov/);
    expect(formatShortDate('not a date', 'en')).toBe(NO_VALUE);
    expect(formatUpdatedAt('', 'en')).toBe(NO_VALUE);
  });
});
