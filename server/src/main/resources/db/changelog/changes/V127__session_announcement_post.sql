-- SESSION-100: the announcement post of a scheduled public session (post type SESSION_ANNOUNCEMENT, system code
-- SESSION_ANNOUNCED).
--
-- source_session_id is the session the post announces, a plain id of the session domain (no foreign key, like
-- group_id: the domains stay separable). The unique index is the "one announcement per session" guard: two triggers for
-- one session (two requests, a redelivery) cannot both create a post; the loser's insert fails and the caller skips it.
-- A unique index on a nullable column lets every other post keep NULL. The type value fits the existing VARCHAR(20)
-- column (exactly 20 characters). Nothing deletes announcement posts, so there is no retention rule beyond the posts table's own.
ALTER TABLE posts ADD COLUMN source_session_id BIGINT;
CREATE UNIQUE INDEX uq_posts_source_session_id ON posts (source_session_id);

ALTER TABLE posts DROP CONSTRAINT chk_post_type;
ALTER TABLE posts ADD CONSTRAINT chk_post_type CHECK (post_type IN ('USER_FEED', 'GROUP_POST', 'GROUP_BROADCAST', 'GROUP_SYSTEM', 'SESSION_POST', 'SEASON_POST', 'SESSION_ANNOUNCEMENT'));
