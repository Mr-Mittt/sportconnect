import { getApiError } from '@/shared/lib/apiError';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { statColumnLabel } from '@/shared/lib/statsCatalog';

type Translate = (key: string, options?: Record<string, unknown>) => string;

const REASON = (value: unknown) => (typeof value === 'string' ? value : undefined);

/**
 * CLIENT-SESSION-62: the line for a failed save of the stats list or of a ranking rule. The server's codes carry a `reason` and a stat (`detail`) that
 * the plain `errors:codes` text cannot use, so the specific ones are written here (en and vi in `groups:settings`); any other coded error falls back to
 * its `errors:codes` text, and `undefined` when there is none (the section shows its own static line).
 * - `SESSION_GROUP_STAT_IN_USE` (409): the group's own ranking rule names the stat, change or remove the rule first.
 * - `SESSION_GROUP_STATS_CONFIG_INVALID` (400) with its `reason`.
 * - `SESSION_RANKING_SORT_INVALID` / `SESSION_RANKING_REQUIRE_INVALID` (400): `STAT_NOT_COLLECTED`, `STAT_NOT_FOR_KIND`.
 */
export function settingsErrorText(t: Translate, error: unknown): string | undefined {
  const apiError = getApiError(error);
  const params = apiError.params ?? {};
  const stat = typeof params.detail === 'string' ? statColumnLabel(params.detail) : '';
  switch (apiError.code) {
    case 'SESSION_GROUP_STAT_IN_USE':
      return t('settings.statsList.errors.inUse', {
        stat,
        kind:
          params.kind === 'PARTNER'
            ? t('settings.ranking.kind.PARTNER')
            : t('settings.ranking.kind.SINGLE'),
      });
    case 'SESSION_GROUP_STATS_CONFIG_INVALID': {
      const reason = REASON(params.reason);
      return reason === undefined
        ? getCodedErrorMessage(error)
        : t(`settings.statsList.errors.invalid.${reason}`, {
            stat,
            defaultValue: t('settings.statsList.errors.invalid.OTHER'),
          });
    }
    case 'SESSION_RANKING_SORT_INVALID':
    case 'SESSION_RANKING_REQUIRE_INVALID': {
      const reason = REASON(params.reason);
      return reason === undefined
        ? getCodedErrorMessage(error)
        : t(`settings.ranking.errors.${reason}`, {
            stat,
            defaultValue: t('settings.ranking.errors.OTHER'),
          });
    }
    default:
      return getCodedErrorMessage(error);
  }
}
