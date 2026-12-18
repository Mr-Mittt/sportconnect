/**
 * CLIENT-SESSION-82: the calendar date (`YYYY-MM-DD`) of an instant as read in a time zone (an IANA id such as `Asia/Ho_Chi_Minh`; `null` or an unknown
 * id reads it in UTC). The group's leaderboard reset date is a date in the group's own zone, so the picker's limits (the day the group was created, today)
 * must be read there, not in the browser's zone.
 */
export function dateInZone(instant: Date | string, timeZone: string | null): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant;
  const format = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  try {
    return format(timeZone ?? 'UTC');
  } catch {
    return format('UTC');
  }
}

/** A `YYYY-MM-DD` date written for the reader's locale (`en` or `vi`), e.g. "Dec 10, 2026"; the date has no zone, so it is never shifted. */
export function formatCalendarDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}
