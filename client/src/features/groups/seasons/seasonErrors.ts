import { getApiError } from '@/shared/lib/apiError';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { formatSeasonRange } from '@/shared/lib/seasonDates';
import type { Season } from './types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * CLIENT-SESSION-43: the line for a failed season write. `SESSION_SEASON_OVERLAP` (409) carries the clashing season's `seasonId`, `startDate` and `endDate`: the line
 * names the season when it is among those loaded and shows the dates in the app's language; every other coded error has its `errors:codes` text; `undefined` when there is
 * none (the screen shows its own static line).
 */
export function seasonErrorText(
  t: Translate,
  error: unknown,
  seasons: readonly Season[],
  locale: string,
): string | undefined {
  const apiError = getApiError(error);
  if (apiError.code === 'SESSION_SEASON_OVERLAP') {
    const params = apiError.params ?? {};
    const start = typeof params.startDate === 'string' ? params.startDate : null;
    const end = typeof params.endDate === 'string' ? params.endDate : null;
    const range = start !== null && end !== null ? formatSeasonRange(start, end, locale) : '';
    const clash = seasons.find((season) => season.id === Number(params.seasonId));
    return clash === undefined
      ? t('group.seasons.errors.overlapUnnamed', { range })
      : t('group.seasons.errors.overlap', { name: clash.name, range });
  }
  if (apiError.code === 'SESSION_SEASON_SESSION_INVALID') {
    // CLIENT-SESSION-67 (SESSION-91, SESSION-92): the reason says which rule refused the session
    const reason = apiError.params?.reason;
    if (typeof reason === 'string') {
      const text = t(`group.seasons.errors.sessionInvalid.${reason}`, { defaultValue: '' });
      if (text !== '') return text;
    }
  }
  return getCodedErrorMessage(error);
}
