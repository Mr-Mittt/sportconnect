-- FEEDBACK-1: the feedback module's table, one row per feedback message a user sends.
-- Written only by submit, read only by the admin list. user_id is a plain id, no foreign key (cross-domain rule).
-- Rows are immutable and nothing deletes from the table; the volume is bounded by the 5-per-user-per-hour limit.
CREATE TABLE feedback (
    id         UUID PRIMARY KEY,
    user_id    UUID                     NOT NULL,
    message    VARCHAR(2000)            NOT NULL,
    page_path  VARCHAR(200)             NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- the rate limit: one user's rows in the last hour
CREATE INDEX idx_feedback_user_created ON feedback (user_id, created_at);
-- the admin list: newest first, id as the tie-breaker so paging is stable
CREATE INDEX idx_feedback_created_id ON feedback (created_at DESC, id);
