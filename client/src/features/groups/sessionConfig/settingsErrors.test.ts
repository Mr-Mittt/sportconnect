import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '@/app/i18n';
import { settingsErrorText } from './settingsErrors';

function failure(status: number, errorCode: string, errorParams?: Record<string, unknown>) {
  return Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status, data: { message: 'x', errorCode, errorParams } },
  });
}
const t = (key: string, options?: Record<string, unknown>) =>
  i18n.t(key, { ns: 'groups', ...options }) as string;

describe('settingsErrorText', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it("a stat used by the group's own rule names the stat and the kind", () => {
    const text = settingsErrorText(
      t,
      failure(409, 'SESSION_GROUP_STAT_IN_USE', { detail: 'wins', kind: 'PARTNER' }),
    );
    expect(text).toBe(
      'Won is used by the Pair ranking rule of this group. Change or remove the rule first.',
    );
  });

  it("an invalid list gives the reason's text with the stat; an unknown reason the generic one", () => {
    expect(
      settingsErrorText(
        t,
        failure(400, 'SESSION_GROUP_STATS_CONFIG_INVALID', {
          reason: 'STAT_DISABLED_BY_SPORT',
          detail: 'scoreAgainst',
        }),
      ),
    ).toBe('Pts against is turned off by the sport.');
    expect(
      settingsErrorText(
        t,
        failure(400, 'SESSION_GROUP_STATS_CONFIG_INVALID', { reason: 'SOMETHING_NEW' }),
      ),
    ).toBe('The list of stats is not valid.');
  });

  it('a ranking rule refused for a stat not collected, or one that is not for the kind', () => {
    expect(
      settingsErrorText(
        t,
        failure(400, 'SESSION_RANKING_SORT_INVALID', {
          reason: 'STAT_NOT_COLLECTED',
          detail: 'losses',
        }),
      ),
    ).toBe("Lost is not one of the group's collected stats.");
    expect(
      settingsErrorText(
        t,
        failure(400, 'SESSION_RANKING_SORT_INVALID', {
          reason: 'STAT_NOT_FOR_KIND',
          detail: 'sessions',
        }),
      ),
    ).toBe('Sessions applies to a single player only, so a Pair ranking cannot use it.');
  });

  it('another coded error falls back to its errors:codes text', () => {
    expect(settingsErrorText(t, failure(403, 'SESSION_GROUP_ADMIN_REQUIRED'))).toBe(
      'Only the group owner or an admin can do that.',
    );
  });
});
