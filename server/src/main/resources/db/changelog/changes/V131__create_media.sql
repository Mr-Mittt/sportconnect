-- MEDIA-1: the media module's table, one row per uploaded picture (design: documentation/md/MEDIA_STORAGE_DESIGN.md section 4).
-- Written by the upload, confirm, claim, release and sweep paths; read by getUrls and the sweep. owner_user_id is a plain id, no
-- foreign key (cross-domain rule). Finished rows (DELETED) are purged by the sweep after 90 days, so the table does not grow forever.
CREATE TABLE media (
    id                UUID PRIMARY KEY,
    owner_user_id     UUID                     NOT NULL,
    purpose           VARCHAR(16)              NOT NULL,
    bucket            VARCHAR(7)               NOT NULL,
    status            VARCHAR(10)              NOT NULL,
    content_type      VARCHAR(20)              NOT NULL,
    size_bytes        BIGINT                   NOT NULL,
    width             INTEGER,
    height            INTEGER,
    attempts          INTEGER                  NOT NULL DEFAULT 0,
    failure_reason    VARCHAR(20),
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    confirmed_at      TIMESTAMP WITH TIME ZONE,
    status_changed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_media_purpose CHECK (purpose IN ('USER_AVATAR', 'USER_COVER', 'GROUP_AVATAR', 'GROUP_COVER')),
    CONSTRAINT chk_media_bucket CHECK (bucket IN ('PUBLIC', 'PRIVATE')),
    CONSTRAINT chk_media_status CHECK (status IN ('PENDING', 'READY', 'ATTACHED', 'RELEASED', 'DELETED'))
);

-- the sweep: rows of one status past an age, and the purge of old DELETED rows
CREATE INDEX idx_media_status_changed ON media (status, status_changed_at);
-- the caller's unused uploads, oldest first: the count and the eviction on every upload URL
CREATE INDEX idx_media_owner_status ON media (owner_user_id, status, created_at);
