import { describe, expect, it } from 'vitest';
import i18n from '@/app/i18n';
import { seasonErrorText } from './seasonErrors';
import type { Season } from './types';

const t = (key: string, options?: Record<string, unknown>) =>
  i18n.t(key, { ns: 'statistics', ...options }) as string;
const failure = (code: string, errorParams?: Record<string, unknown>) => ({
  isAxiosError: true,
  response: {
    status: 409,
    data: { success: false, message: 'English prose', data: null, errorCode: code, errorParams },
  },
});
const seasons = [{ id: 7, name: 'Autumn ladder' }] as Season[];

describe('seasonErrorText', () => {
  it('an overlap names the clashing season when it is loaded, and shows its dates in the app language', () => {
    const text = seasonErrorText(
      t,
      failure('SESSION_SEASON_OVERLAP', {
        seasonId: 7,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
      seasons,
      'en',
    );
    expect(text).toBe(
      'These dates overlap with season "Autumn ladder" (Nov 1 – Nov 30, 2026). Pick dates that do not.',
    );
  });

  it('an overlap with a season that is not loaded still shows its dates', () => {
    const text = seasonErrorText(
      t,
      failure('SESSION_SEASON_OVERLAP', {
        seasonId: 99,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
      seasons,
      'en',
    );
    expect(text).toBe(
      'These dates overlap with another season (Nov 1 – Nov 30, 2026). Pick dates that do not.',
    );
  });

  it('every other coded error has its errors:codes text, and an unknown failure has none', () => {
    expect(seasonErrorText(t, failure('SESSION_SEASON_LIMIT'), seasons, 'en')).toBe(
      'A group can have at most 2 open seasons. Cancel or finish one first.',
    );
    expect(seasonErrorText(t, failure('SESSION_SEASON_NOT_EDITABLE'), seasons, 'en')).toBe(
      'A season can only be edited before it starts.',
    );
    expect(seasonErrorText(t, new Error('boom'), seasons, 'en')).toBeUndefined();
  });

  it.each([
    ['NOT_FOUND', 'That session does not exist any more.'],
    ['NOT_IN_GROUP', "That session is not one of this group's."],
    ['OUT_OF_RANGE', 'That session ends outside the season.'],
    ['CANCELLED', 'A cancelled session cannot be added to a season.'],
    ['NOT_SCHEDULED', 'A draft session cannot be added to a season.'],
    ['TOO_MANY', 'At most 20 sessions at a time.'],
  ])('a refused session says its reason: %s', (reason, text) => {
    expect(seasonErrorText(t, failure('SESSION_SEASON_SESSION_INVALID', { reason }), [], 'en')).toBe(text);
  });

  it('a refused session with no known reason falls back to the code text', () => {
    expect(seasonErrorText(t, failure('SESSION_SEASON_SESSION_INVALID', { reason: 'SOMETHING_NEW' }), [], 'en')).toBe(
      'That session cannot be part of this season.',
    );
  });
});
