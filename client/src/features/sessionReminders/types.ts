/** Mirrors `ReminderAreaType` (SESSION-110): one saved venue, or the player's own profile region. */
export type ReminderAreaType = 'LOCATION' | 'PROFILE_REGION';

/** Mirrors `ReminderTimeMode` (SESSION-110): how the range reads. */
export type ReminderTimeMode = 'WINDOW' | 'BEFORE' | 'AFTER';

/**
 * 1:1 with `SessionReminderResponse` (`GET /api/session-reminders`). The server fills the open end of a
 * `BEFORE` (from the moment of creation) and an `AFTER` (to the start of the next local day), so both
 * instants are always present; the row reads only the ones the mode gives the player.
 */
export interface SessionReminder {
  id: number;
  sportId: number;
  areaType: ReminderAreaType;
  /** Present for `LOCATION`, `null` for `PROFILE_REGION`. */
  locationId: number | null;
  timeMode: ReminderTimeMode;
  /** The IANA zone the reminder was set in (the browser's, CLIENT-SESSION-85). */
  zoneId: string;
  fromAt: string | null;
  toAt: string | null;
  createdAt: string;
}

/** `POST /api/session-reminders` body (`CreateSessionReminderRequest`). Only what the mode needs is sent. */
export interface CreateSessionReminderPayload {
  sportId: number;
  areaType: ReminderAreaType;
  locationId?: number;
  timeMode: ReminderTimeMode;
  zoneId: string;
  /** `WINDOW` and `AFTER` only. */
  fromAt?: string;
  /** `WINDOW` and `BEFORE` only. */
  toAt?: string;
}
