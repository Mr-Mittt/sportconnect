package com.sportconnect.session.reminder;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDate;

/**
 * SESSION-110 — deletes the reminders whose date is before today (app zone), in batches of {@link #BATCH}, each batch in its
 * own short transaction. Idempotent: two instances running it at once delete disjoint or no rows, and a repeat finds nothing.
 * Bounded: at most {@link #MAX_BATCHES} batches per run, the rest waits for the next day.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionReminderPruner {

    static final int BATCH = 1000;
    static final int MAX_BATCHES = 1000;

    private final SessionReminderRepository repository;
    private final ReminderCalendar calendar;

    /** Deletes every lapsed reminder (up to the cap per run) and returns how many were deleted. */
    public int prune() {
        LocalDate today = calendar.today();
        int total = 0;
        for (int i = 0; i < MAX_BATCHES; i++) {
            int deleted = repository.deleteLapsedBatch(today, BATCH);
            total += deleted;
            if (deleted < BATCH) {
                break;
            }
        }
        if (total > 0) {
            log.info("Pruned {} lapsed session reminders (dated before {})", total, today);
        }
        return total;
    }
}
