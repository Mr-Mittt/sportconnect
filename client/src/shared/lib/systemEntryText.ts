import i18next from 'i18next';
import { fieldChangeEntryText, isFieldChangeCode } from '@/shared/lib/fieldChangeEntry';
import { monthDayOrdinal, weekdayName } from '@/shared/lib/recurrenceDay';
import { formatSeasonDay } from '@/shared/lib/seasonDates';
import { formatCalendarDate } from '@/shared/lib/zonedDate';

/**
 * CLIENT-GL-51: the en/vi sentence for a server-written entry (a `SESSION_SYSTEM` comment or the group
 * welcome post) from its `systemCode` and `systemParams` (SESSION-GL-63). The stored English `content` is the
 * fallback for every case this cannot show faithfully: an entry written before the codes existed (no code),
 * a code from a newer server (no key here), or params that do not fill the sentence (a name missing).
 *
 * CLIENT-SESSION-51: the `SESSION_*_CHANGED` codes (a host's edit of a `PREPARING` session) have one sentence per shape
 * (added, updated, changed, removed) chosen from their `old`/`new` params, where an empty string is a value, not a hole:
 * see `fieldChangeEntry.ts`. `SESSION_ATTRIBUTES_CHANGED` has only `name`, so it is an ordinary template below.
 */
export function systemEntryText(
  code: string | null | undefined,
  params: Record<string, string> | null | undefined,
  fallback: string,
): string {
  if (code === null || code === undefined) return fallback;
  if (isFieldChangeCode(code)) return fieldChangeEntryText(code, params) ?? fallback;
  // CLIENT-SESSION-82: a leaderboard reset that was cleared has an empty `date`; it has its own sentence, and a date is written for the reader's locale
  const isResetCleared = code === 'GROUP_STATS_RESET' && params?.date === '';
  const path = `systemEntries.${isResetCleared ? 'GROUP_STATS_RESET_CLEARED' : code}`;
  const template: unknown =
    i18next.getResource(i18next.language, 'enums', path) ??
    i18next.getResource('en', 'enums', path);
  if (typeof template !== 'string') return fallback;
  const values = code === 'GROUP_STATS_RESET' ? groupResetParams(params) : isGroupSessionCode(code) ? groupSessionParams(params) : isGroupSeasonCode(code) ? groupSeasonParams(params) : (params ?? {});
  // Every `{{placeholder}}` of the sentence needs a param, otherwise i18next would print a hole.
  const missing = [...template.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].some(
    (match) => values[match[1]] === undefined || values[match[1]] === '',
  );
  return missing ? fallback : i18next.t(`enums:${path}`, values);
}

/** CLIENT-SESSION-82: `GROUP_STATS_RESET`'s `date` (`yyyy-MM-dd`, in the group's timezone) is written for the reader's locale; anything else is left as it came. */
function groupResetParams(params: Record<string, string> | null | undefined): Record<string, string> {
  const values = { ...(params ?? {}) };
  if (values.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(values.date)) values.date = formatCalendarDate(values.date, i18next.language);
  return values;
}

/** CLIENT-SESSION-43: the season codes of the group feed (`GROUP_SEASON_CREATED`, `_STARTED`, `_FINALISED`, `_CANCELLED`). */
function isGroupSeasonCode(code: string): boolean {
  return code.startsWith('GROUP_SEASON_');
}

/**
 * Their `startDate` and `endDate` are local dates (`yyyy-MM-dd`, written in the group's timezone at the moment of writing): the sentence shows them as "1 Nov"
 * and "30 Nov 2026" in the app's language. A value that is not such a date is left as it came.
 */
function groupSeasonParams(params: Record<string, string> | null | undefined): Record<string, string> {
  const values = { ...(params ?? {}) };
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (values.startDate !== undefined && iso.test(values.startDate)) values.startDate = formatSeasonDay(values.startDate, i18next.language, !values.endDate?.startsWith(values.startDate.slice(0, 4)));
  if (values.endDate !== undefined && iso.test(values.endDate)) values.endDate = formatSeasonDay(values.endDate, i18next.language, true);
  return values;
}

/** CLIENT-GROUP-SESSION-4: the group-session configuration codes (a recurrence added, changed or deleted, generation turned on or off, the mode switched). */
function isGroupSessionCode(code: string): boolean {
  return code.startsWith('GROUP_SESSION_');
}

/**
 * Their `mode` (`WEEKLY` | `MONTHLY`) and `day` (a number: the weekday 1 to 7, or the day of the month 1 to 31) are raw: the sentence needs the
 * mode as a word ("weekly") and the day as a phrase ("Monday", "the 12th"), which depend on the mode and on the language. A value this cannot
 * read is left as it came, so a template with a hole falls back to the stored English text.
 */
function groupSessionParams(
  params: Record<string, string> | null | undefined,
): Record<string, string> {
  const values = { ...(params ?? {}) };
  const mode = values.mode;
  if (mode !== 'WEEKLY' && mode !== 'MONTHLY') return values;
  const day = Number(values.day);
  if (
    values.day !== undefined &&
    values.day !== '' &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= (mode === 'WEEKLY' ? 7 : 31)
  ) {
    const label = mode === 'WEEKLY' ? weekdayName(day) : monthDayOrdinal(day);
    values.day = i18next.t(`enums:systemEntries.dayPhrase.${mode}`, { day: label });
  }
  values.mode = i18next.t(`enums:systemEntries.modeWord.${mode}`);
  return values;
}
