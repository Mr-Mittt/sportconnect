package com.sportconnect.social.post.entity;

import com.sportconnect.common.outbox.OutboxEvent;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/**
 * This module's own outbox table (B7), built on {@link OutboxEvent}'s shared shape (C3), same pattern as {@code session-impl}'s
 * {@code SessionOutboxEvent} and {@code user-impl}'s {@code UserOutboxEvent}. Rows are written in the same transaction as the like
 * or comment that triggers them and drained to the {@code sportconnect.events} exchange by {@code PostOutboxRelayJob}. See
 * {@code modules/social/post-impl/docs/MVP/B7_NOTIFICATION_OUTBOX_WIRING.md} for the event list and design.
 */
@Entity
@Table(name = "post_outbox_events")
public class PostOutboxEvent extends OutboxEvent {
}
