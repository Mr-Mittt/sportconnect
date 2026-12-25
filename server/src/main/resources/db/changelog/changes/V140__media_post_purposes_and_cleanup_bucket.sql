-- MEDIA-5: two picture purposes for posts (POST_PUBLIC: public bucket, POST_PRIVATE: private bucket) and the column that lets a
-- picture move between buckets (changeBucket copies the variants, switches `bucket` and records the old one here; the sweep deletes
-- the old objects after a grace period and clears the column). No row is touched.
-- The purpose column is VARCHAR(16); the new values are 11 and 12 characters.
ALTER TABLE media DROP CONSTRAINT chk_media_purpose;
ALTER TABLE media ADD CONSTRAINT chk_media_purpose
    CHECK (purpose IN ('USER_AVATAR', 'USER_COVER', 'GROUP_AVATAR', 'GROUP_COVER', 'GROUP_FUND_QR', 'POST_PUBLIC', 'POST_PRIVATE'));

ALTER TABLE media ADD COLUMN cleanup_bucket VARCHAR(7);
ALTER TABLE media ADD CONSTRAINT chk_media_cleanup_bucket CHECK (cleanup_bucket IS NULL OR cleanup_bucket IN ('PUBLIC', 'PRIVATE'));

-- The sweep's "old objects still to delete" candidates; almost always empty, so the index stays tiny.
CREATE INDEX idx_media_cleanup ON media (status_changed_at) WHERE cleanup_bucket IS NOT NULL;
