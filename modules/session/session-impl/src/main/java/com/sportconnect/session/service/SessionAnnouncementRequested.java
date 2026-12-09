package com.sportconnect.session.service;

/**
 * SESSION-100 — published inside the transaction that leaves a standalone public session {@code SCHEDULED} (at creation, or when
 * {@code scheduleSession} moves a {@code PREPARING} one); handled only after it commits, by {@link SessionAnnouncementListener}.
 * It carries the id only: the handler re-reads the session and decides.
 */
public record SessionAnnouncementRequested(Long sessionId) {
}
