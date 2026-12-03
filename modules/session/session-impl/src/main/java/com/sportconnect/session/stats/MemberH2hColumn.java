package com.sportconnect.session.stats;

import java.util.Map;

/**
 * SESSION-76 (readers query only the columns they need): the one column the head-to-head reads select from a member's row. A record
 * selected by a constructor expression, so no entity is loaded and {@code stats} and {@code history} are never read.
 */
public record MemberH2hColumn(Map<String, Object> h2h) {
}
