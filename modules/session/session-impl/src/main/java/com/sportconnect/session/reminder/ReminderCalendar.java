package com.sportconnect.session.reminder;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * SESSION-110 — the one definition of "today" for session reminders: the date in the app's zone ({@code
 * app.session.reminder.zone}, default {@code Asia/Ho_Chi_Minh}). A reminder is active while its date is today or later and is
 * deleted once it is before today, so the list, the cap and the prune job agree. The app supports only Vietnam today; this
 * boundary assumes one zone until another country is supported (matching in SESSION-111 still reads each session's own location
 * zone).
 */
@Component
public class ReminderCalendar {

    private final ZoneId zone;

    /** Replaceable in tests; not a constructor dependency. */
    Clock clock = Clock.systemUTC();

    public ReminderCalendar(@Value("${app.session.reminder.zone:Asia/Ho_Chi_Minh}") String zoneId) {
        this.zone = ZoneId.of(zoneId);
    }

    /** Today's date in the app's zone. */
    public LocalDate today() {
        return LocalDate.now(clock.withZone(zone));
    }

    /** Today's date in {@code zoneId}. */
    public LocalDate today(ZoneId zoneId) {
        return LocalDate.now(clock.withZone(zoneId));
    }

    /** The app's zone. */
    public ZoneId zone() {
        return zone;
    }
}
