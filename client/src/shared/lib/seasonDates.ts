import { format } from 'date-fns';
import { formatLocalized } from './localizedDate';

/**
 * CLIENT-SESSION-43: season dates are plain local dates (`yyyy-MM-dd`, read in the group's timezone by the server). They are shown as they come, never converted:
 * parsing one as a UTC calendar date and formatting it in UTC keeps the day the server meant whatever the browser's zone is.
 */
function utcDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** "1 Nov" (or "1 Nov 2026" with `withYear`), in the app's language. */
export function formatSeasonDay(iso: string, locale: string, withYear = false): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(utcDate(iso));
}

/** "1 Nov – 30 Nov 2026": the year is shown once, on the last day, unless the two days are in different years. */
export function formatSeasonRange(startIso: string, endIso: string, locale: string): string {
  const sameYear = startIso.slice(0, 4) === endIso.slice(0, 4);
  return `${formatSeasonDay(startIso, locale, !sameYear)} – ${formatSeasonDay(endIso, locale, true)}`;
}

/** How many days the two dates cover, both included (`2026-11-01`, `2026-11-30` is 30); `0` when a date is missing or the end is before the start. */
export function daysCovered(startIso: string, endIso: string): number {
  if (startIso === '' || endIso === '') return 0;
  const span =
    Math.round((utcDate(endIso).getTime() - utcDate(startIso).getTime()) / 86_400_000) + 1;
  return span > 0 ? span : 0;
}

/** The date `days` after (or before, negative) a `yyyy-MM-dd` date, as `yyyy-MM-dd`. */
export function addDays(iso: string, days: number): string {
  const date = utcDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The latest last day a season starting on `startIso` can have: `maxDays` days counted with both ends (start + maxDays - 1). */
export function seasonEndLimit(startIso: string, maxDays: number): string {
  return addDays(startIso, maxDays - 1);
}

/**
 * "Nov 21, 08:00 – 10:00" (vi: "21 thg 11, 08:00 – 10:00"): a session's start and the time it ends, in the viewer's own clock, as the other session lists
 * show it. When it ends on another day the end carries its date too.
 */
export function formatSessionSpan(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameDay = start.toDateString() === end.toDateString();
  return `${formatLocalized(start, 'monthDayTime')} – ${sameDay ? format(end, 'HH:mm') : formatLocalized(end, 'monthDayTime')}`;
}
