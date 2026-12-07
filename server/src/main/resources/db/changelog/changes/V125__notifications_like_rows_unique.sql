-- NTF-9: a like notification has ONE row per (recipient, type, entity) for good: a new like on a read row reopens it instead of starting a
-- second one. This partial unique index is what makes two likes at once safe: the loser of the race inserts nothing (INSERT ... ON CONFLICT
-- DO NOTHING in NotificationRepository.insertLikeRowIfAbsent) and updates the winner's row under a row lock. Only the like types are
-- covered; comment, reply and session notifications keep the older rule (reading closes the group, the next event starts a new row), so
-- they can have several rows per key and need no uniqueness. H2 (the test database) has no partial indexes: the concurrency is proven on
-- PostgreSQL only (NotificationLikeConcurrencyPostgresTest).
CREATE UNIQUE INDEX ux_notifications_like_key
    ON notifications (recipient_user_id, type, entity_type, entity_id)
    WHERE type IN ('post.like.created', 'post.comment_like.created', 'session.like.created', 'session.comment_like.created');
