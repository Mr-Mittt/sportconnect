package com.sportconnect.session.reminder;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;

/**
 * SESSION-110 — the one clock and the app zone of session reminders. The app zone ({@code app.session.reminder.zone}, default
 * {@code Asia/Ho_Chi_Minh}) is the zone whose reminders the prune job cleans. A reminder is active while its end instant is in the future and lapses (is
 * deleted) once it has passed, so the list, the cap, the create check and the prune job all compare against {@link #now()}.
 */
@Component
public class ReminderCalendar {

    private final ZoneId zone;

    public ReminderCalendar(@Value("${app.session.reminder.zone:Asia/Ho_Chi_Minh}") String zoneId) {
        this.zone = ZoneId.of(zoneId);
    }

    /** The app's zone. */
    public ZoneId zone() {
        return zone;
    }

    /** Replaceable in tests; not a constructor dependency. */
    Clock clock = Clock.systemUTC();

    /** The current instant. */
    public Instant now() {
        return clock.instant();
    }
}
