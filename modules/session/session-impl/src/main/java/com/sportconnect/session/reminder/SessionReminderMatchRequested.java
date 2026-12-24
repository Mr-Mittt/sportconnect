package com.sportconnect.session.reminder;

/**
 * SESSION-111 — published inside the transaction that leaves a public session {@code SCHEDULED} (at creation, or when {@code
 * scheduleSession} moves a {@code PREPARING} one), next to SESSION-100's announcement request; handled only after it commits, by
 * {@link SessionReminderMatchListener}. It carries the id only: the matcher re-reads the session and decides.
 */
public record SessionReminderMatchRequested(Long sessionId) {
}
