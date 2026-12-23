-- MEDIA-4: a fourth kind of picture, the group fund Treasurer's bank QR (GROUP_FUND_QR: private bucket, the whole picture at 800 px).
-- Only the purpose check changes; no row is touched. The column is VARCHAR(16) and the new value is 13 characters.
ALTER TABLE media DROP CONSTRAINT chk_media_purpose;
ALTER TABLE media ADD CONSTRAINT chk_media_purpose
    CHECK (purpose IN ('USER_AVATAR', 'USER_COVER', 'GROUP_AVATAR', 'GROUP_COVER', 'GROUP_FUND_QR'));
