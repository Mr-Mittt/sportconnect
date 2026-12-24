package com.sportconnect.session.service;

import java.util.List;

/**
 * SESSION-113 — published inside the transaction that moves sessions to {@code ONGOING}, {@code CANCELLED} or {@code COMPLETED};
 * handled only after it commits, by {@link SessionAnnouncementRemovalListener}, which removes their announcement posts (SESSION-100).
 * It carries ids only; a session that never had a post is simply not matched.
 */
public record SessionAnnouncementsEnded(List<Long> sessionIds) {
}
