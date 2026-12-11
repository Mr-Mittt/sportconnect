package com.sportconnect.group.entity;

import com.sportconnect.common.outbox.OutboxEvent;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/**
 * This module's own outbox table (B31, V129), built on {@link OutboxEvent}'s shared shape (C3), same pattern as post-impl's
 * {@code PostOutboxEvent}. Rows are written in the same transaction as the fund task step that triggers them and drained to the
 * {@code sportconnect.events} exchange by {@code GroupOutboxRelayJob}. B21 writes its join request and invitation events here too.
 */
@Entity
@Table(name = "group_outbox_events")
public class GroupOutboxEvent extends OutboxEvent {
}
