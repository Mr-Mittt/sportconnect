-- B13: a post's picture is an uploaded picture of the media module, kept by id only (no foreign key across domains).
-- media_id is set for every picture added from now on; its URLs are resolved at read time (public CDN URL or signed URL), so
-- media_url and thumbnail_url stay empty for those rows. Rows made before (raw client strings) keep their URLs and have no media_id.
-- No index on media_id: nothing reads post_media by it (media.claim already keeps one picture on one post).
ALTER TABLE post_media ADD COLUMN media_id UUID;
ALTER TABLE post_media ALTER COLUMN media_url DROP NOT NULL;
ALTER TABLE post_media ADD CONSTRAINT chk_post_media_source CHECK (media_url IS NOT NULL OR media_id IS NOT NULL);
