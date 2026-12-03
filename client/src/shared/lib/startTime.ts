import { differenceInCalendarDays, format, isSameDay } from 'date-fns';
import i18next from 'i18next';
import { formatLocalized } from '@/shared/lib/localizedDate';

/**
 * Formats a future ISO timestamp the way the mockup labels upcoming matches:
 * "Today, 19:00", "Tomorrow, 19:00", weekday within a week ("Wed, 18:30"),
 * then date beyond that ("Jul 14, 18:30"). Counterpart of formatRelativeTime,
 * which only handles the past. Calendar-day based, so 23:00 → 01:00 still says
 * "Tomorrow" rather than "Today". CLIENT-SESSION-30: 24-hour clock (was 12-hour).
 */
export function formatStartTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const days = differenceInCalendarDays(date, now);
  if (days === 0) {
    return i18next.t('session:startTime.today', { time: format(date, 'HH:mm') });
  }
  if (days === 1) {
    return i18next.t('session:startTime.tomorrow', { time: format(date, 'HH:mm') });
  }
  if (days > 1 && days < 7) {
    return formatLocalized(date, 'weekdayTime');
  }
  return formatLocalized(date, 'monthDayTime');
}

/**
 * CLIENT-GROUP-SESSION-2 (SESSION-GROUP-12): the end of a session worth showing, or `null`. A session cancelled without a
 * duration has its end set to its start (the server's rule, so a history can place it), which is "no end" for a reader: an end
 * that is not after the start is dropped, so a cancelled draft shows "19:00", never "19:00 – 19:00". Applies to every session,
 * standalone or group.
 */
export function distinctEnd(startIso: string, endIso: string | null): string | null {
  if (endIso === null) return null;
  return new Date(endIso).getTime() > new Date(startIso).getTime() ? endIso : null;
}

/**
 * CLIENT-SESSION-30: a session card's time line — `formatStartTime` for the start, then
 * " – " and the end. Same calendar day as the start → just the end's clock time
 * ("Today, 15:00 – 17:00"); a different day → the end date too ("Today, 22:00 – Sep 25, 01:00"), so
 * an overnight session is never misread. No end time (`scheduledEndAt` is null) → the start only.
 * Both ends render in the viewer's zone, like the start always has.
 */
export function formatSessionTimeRange(
  startIso: string,
  endIso: string | null,
  now: Date = new Date(),
): string {
  const start = formatStartTime(startIso, now);
  const shownEnd = distinctEnd(startIso, endIso);
  if (shownEnd === null) return start;
  const endDate = new Date(shownEnd);
  const end = isSameDay(new Date(startIso), endDate)
    ? format(endDate, 'HH:mm')
    : formatLocalized(endDate, 'monthDayTime');
  return `${start} – ${end}`;
}

/**
 * CLIENT-SESSION-10: `SessionDetailModal`'s header status row — always "EEE, MMM d · HH:mm"
 * ("Sun, Aug 16 · 18:00"), per design-reference-session-modal.html. Deliberately distinct from
 * `formatStartTime` above: the header is a persistent, single display a user reads once and takes
 * in fully, so it always shows the full weekday + date rather than `formatStartTime`'s
 * relative-shorthand ("Today"/"Tomorrow"/weekday-only) built for compact, frequently-rescanned
 * card rows.
 *
 * CLIENT-SESSION-30: 24-hour clock, plus an optional end — same day → "Sun, Aug 16 · 18:00 – 20:00",
 * a different day → the end's weekday/date too ("Sun, Aug 16 · 22:00 – Mon, Aug 17 · 01:00"); a null
 * or omitted end shows the start only.
 */
export function formatSessionHeaderDateTime(iso: string, endIso: string | null = null): string {
  const start = new Date(iso);
  const startLabel = formatLocalized(start, 'weekdayMonthDayTime');
  const shownEnd = distinctEnd(iso, endIso);
  if (shownEnd === null) return startLabel;
  const end = new Date(shownEnd);
  return `${startLabel} – ${isSameDay(start, end) ? format(end, 'HH:mm') : formatLocalized(end, 'weekdayMonthDayTime')}`;
}
