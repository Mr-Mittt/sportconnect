-- A26: the region of the profile's owner, copied onto the profile row so "how many profiles for sport S in region R" is one
-- index-only count inside the sport domain (users.region_id belongs to the user domain; no cross-domain join). Written by the
-- sport domain only: UserServiceImpl.applyGeoSelection calls UserSportProfileService.updateRegionForUser when a user's region
-- changes, and createProfile reads the owner's region (row lock on users) when it inserts a new row. A plain id, no foreign key
-- (other domain). NULL = the owner has no region. Idempotent (IF NOT EXISTS) so the PostgreSQL test can run this exact file
-- against a schema Hibernate already built.
ALTER TABLE user_sport_profiles ADD COLUMN IF NOT EXISTS region_id BIGINT;

-- One-time backfill, every profile (active or not, deactivated owner or not: the count includes them all). Same cross-domain
-- one-off as V110. Users without a region keep NULL.
UPDATE user_sport_profiles p
SET region_id = u.region_id
FROM users u
WHERE u.id = p.user_id AND u.region_id IS NOT NULL;

-- Serves countBySportIdAndRegionId (the region-count endpoint).
CREATE INDEX IF NOT EXISTS idx_usp_sport_region ON user_sport_profiles (sport_id, region_id);
