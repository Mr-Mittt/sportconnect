-- B7: post-impl's own outbox table, built on common's OutboxEvent shape (C3), same pattern as session_outbox_events (V054) and
-- user_outbox_events (V060). Written in the same transaction as the like or comment that triggers a notification
-- (post.like.*, post.comment.created, post.comment.replied, post.comment_like.*), drained to the sportconnect.events exchange by
-- PostOutboxRelayJob. No FKs: domain-scoped, ids only, like every other outbox table. Times are instants (timestamptz, C13).
CREATE TABLE post_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMPTZ
);

-- PostOutboxRelayJob.drain() only queries status = 'PENDING' (findTop50ByStatusOrderByCreatedAtAsc). SENT rows are never deleted (C17
-- files the retention), so the partial index keeps the hot query off the history, as for the other two outbox tables.
CREATE INDEX idx_post_outbox_events_pending_created ON post_outbox_events(created_at)
    WHERE status = 'PENDING';
