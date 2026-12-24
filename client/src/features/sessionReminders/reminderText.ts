import { format, isSameDay } from 'date-fns';
import type { TFunction } from 'i18next';
import { formatSessionHeaderDateTime } from '@/shared/lib/startTime';
import { formatLocalized } from '@/shared/lib/localizedDate';
import type { SessionReminder } from './types';

/**
 * The time rule of a listed reminder as one line, in the viewer's zone (the reminder was set in the browser's zone, owner
 * 2026-12-24): `WINDOW` reads both ends, `BEFORE` only its end, `AFTER` only its start. The server fills the open end of the other
 * two modes, and that end is never shown.
 */
export function describeReminderRule(reminder: SessionReminder, t: TFunction<'session'>): string {
  const from = reminder.fromAt === null ? '' : formatSessionHeaderDateTime(reminder.fromAt);
  const to = reminder.toAt === null ? '' : formatSessionHeaderDateTime(reminder.toAt);
  if (reminder.timeMode === 'BEFORE') return t('reminders.rule.before', { to });
  if (reminder.timeMode === 'AFTER') return t('reminders.rule.after', { from });
  if (reminder.fromAt !== null && reminder.toAt !== null) {
    const start = new Date(reminder.fromAt);
    const end = new Date(reminder.toAt);
    if (isSameDay(start, end)) {
      return t('reminders.rule.windowSameDay', {
        day: formatLocalized(start, 'weekdayMonthDay'),
        from: format(start, 'HH:mm'),
        to: format(end, 'HH:mm'),
      });
    }
  }
  return t('reminders.rule.window', { from, to });
}

/** The place of a listed reminder: the venue's name (a neutral `…` until it is read), or the player's own region. */
export function describeReminderPlace(
  reminder: SessionReminder,
  venueNames: Map<number, string>,
  regionName: string | null,
  t: TFunction<'session'>,
): string {
  if (reminder.areaType === 'PROFILE_REGION') {
    return regionName === null
      ? t('reminders.place.region')
      : t('reminders.place.regionNamed', { name: regionName });
  }
  return (
    (reminder.locationId !== null ? venueNames.get(reminder.locationId) : undefined) ??
    t('reminders.place.venueLoading')
  );
}
