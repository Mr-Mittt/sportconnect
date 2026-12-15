-- U30: a user's avatar and cover come from an uploaded picture (media module, MEDIA-1). The user row keeps only the media id; the
-- public CDN URL stays in avatar_url / cover_url, so every reader of those columns is unchanged. No foreign key: media is another
-- domain's table (cross-domain rule). Nullable: a user with no picture, or a Google or legacy URL, has no media id.
ALTER TABLE users ADD COLUMN avatar_media_id UUID;
ALTER TABLE users ADD COLUMN cover_media_id UUID;
