import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import { toOffsetAwareIso } from '@/shared/lib/scheduledStart';
import type { Location } from '@/shared/types/location';
import type { CreateSessionReminderPayload, ReminderAreaType, ReminderTimeMode } from './types';

/** A window may not run longer than this (SESSION-110 `SESSION_REMINDER_TIME_INVALID`). */
export const WINDOW_MAX_HOURS = 25;
/** A `BEFORE` reminder may not look further ahead than this (SESSION-110). */
export const BEFORE_MAX_DAYS = 90;

/** What the add form holds. `from` and `to` are the pickers' `yyyy-MM-dd'T'HH:mm` values (browser zone, `''` while unset). */
export interface ReminderFormValues {
  sportId: number | null;
  area: ReminderAreaType;
  location: Location | null;
  timeMode: ReminderTimeMode;
  from: string;
  to: string;
}

/** One entry per rule a form can break; each has its own en/vi line (`session:reminders.form.validation.*`). */
export type ReminderFormError =
  'sport' | 'location' | 'from' | 'to' | 'order' | 'tooLong' | 'tooFar' | 'past';

const HOUR_MS = 60 * 60 * 1000;

/** A picker value read as the browser's local time (`new Date('yyyy-MM-ddTHH:mm')` is local by the ECMAScript rule). */
function localInstant(value: string): Date {
  return new Date(value);
}

/**
 * The rules the server enforces (SESSION-110), checked before sending so a mistake is a field message and not a round trip:
 * a sport, a venue for a venue reminder; `WINDOW` needs both ends, the end after the start, at most {@link WINDOW_MAX_HOURS}
 * apart, and not already over; `BEFORE` needs its end, in the future and at most {@link BEFORE_MAX_DAYS} ahead; `AFTER` needs its
 * start, and its day (the range runs to the start of the next local day) must not be over. The server stays the authority and its
 * coded errors still show if it disagrees.
 */
export function validateReminderForm(
  values: ReminderFormValues,
  now: Date = new Date(),
): ReminderFormError[] {
  const errors: ReminderFormError[] = [];
  if (values.sportId === null) errors.push('sport');
  if (values.area === 'LOCATION' && values.location === null) errors.push('location');

  if (values.timeMode === 'WINDOW') {
    if (values.from === '') errors.push('from');
    if (values.to === '') errors.push('to');
    if (values.from !== '' && values.to !== '') {
      const from = localInstant(values.from);
      const to = localInstant(values.to);
      if (to <= from) {
        errors.push('order');
      } else if (to.getTime() - from.getTime() > WINDOW_MAX_HOURS * HOUR_MS) {
        errors.push('tooLong');
      }
      if (to <= now) errors.push('past');
    }
  } else if (values.timeMode === 'BEFORE') {
    if (values.to === '') {
      errors.push('to');
    } else {
      const to = localInstant(values.to);
      if (to <= now) errors.push('past');
      else if (to > addDays(now, BEFORE_MAX_DAYS)) errors.push('tooFar');
    }
  } else if (values.from === '') {
    errors.push('from');
  } else if (startOfDay(addDays(localInstant(values.from), 1)) <= now) {
    errors.push('past');
  }
  return errors;
}

/**
 * The `POST /api/session-reminders` body for a **valid** form (call {@link validateReminderForm} first): the picker values become
 * offset-aware instants (`toOffsetAwareIso`, as the create form does), the zone is always the browser's (owner, 2026-12-24), and
 * only what the mode needs is sent: `WINDOW` both ends, `BEFORE` only `toAt`, `AFTER` only `fromAt`; `locationId` only for a venue.
 */
export function buildReminderPayload(
  values: ReminderFormValues,
  zoneId: string,
): CreateSessionReminderPayload {
  if (values.sportId === null) throw new Error('A reminder needs a sport');
  const payload: CreateSessionReminderPayload = {
    sportId: values.sportId,
    areaType: values.area,
    timeMode: values.timeMode,
    zoneId,
  };
  if (values.area === 'LOCATION' && values.location !== null)
    payload.locationId = values.location.id;
  if (values.timeMode !== 'BEFORE') payload.fromAt = toOffsetAwareIso(values.from);
  if (values.timeMode !== 'AFTER') payload.toAt = toOffsetAwareIso(values.to);
  return payload;
}

/**
 * `to` moved by the whole days `from` moved (same time of day, same distance), so a range does not
 * end before it starts when the start day changes; unchanged when either side is not a full local value.
 */
export function followFromDay(oldFrom: string, newFrom: string, to: string): string {
  if (oldFrom === '' || newFrom === '' || to === '') return to;
  const days = differenceInCalendarDays(new Date(newFrom), new Date(oldFrom));
  if (days === 0 || Number.isNaN(days)) return to;
  return format(addDays(new Date(to), days), "yyyy-MM-dd'T'HH:mm");
}
