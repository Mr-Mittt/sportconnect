-- B31: group-impl's own outbox table, built on common's OutboxEvent shape (C3), same pattern as post_outbox_events (V124),
-- session_outbox_events (V054) and user_outbox_events (V060). Written in the same transaction as the fund task step that triggers a
-- notification (group.fund.task.*), drained to the sportconnect.events exchange by GroupOutboxRelayJob. B21 reuses it for the join
-- request and invitation events. No FKs: domain-scoped, ids only. Times are instants (timestamptz, C13).
CREATE TABLE group_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMPTZ
);

-- GroupOutboxRelayJob.drain() only queries status = 'PENDING'. SENT rows are never deleted (C17 files the retention), so the partial
-- index keeps the hot query off the history, as for the other outbox tables.
CREATE INDEX idx_group_outbox_events_pending_created ON group_outbox_events(created_at)
    WHERE status = 'PENDING';
