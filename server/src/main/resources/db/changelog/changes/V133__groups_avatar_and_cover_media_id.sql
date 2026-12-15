-- B35: a group's avatar and cover come from an uploaded picture (media module, MEDIA-1). The group row keeps only the media id; there
-- is no URL column to fill, because every group picture lives in the private bucket and its signed URL expires, so it is resolved at
-- read time. avatar_url / cover_url stay for old rows (a legacy string with no media id). No foreign key: media is another domain's
-- table (cross-domain rule). Nullable: a group with no picture, or a legacy URL, has no media id.
ALTER TABLE groups ADD COLUMN avatar_media_id UUID;
ALTER TABLE groups ADD COLUMN cover_media_id UUID;
