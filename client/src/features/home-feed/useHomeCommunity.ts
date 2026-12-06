import { useMyProfile } from '@/features/profile/useMyProfile';
import { NO_COMMUNITY, type CommunityValue } from '@/shared/lib/community';

/**
 * FEED-16: the community the Home feed adds to the feed request: the reader's profile country and region (a profile that loads a moment later
 * still applies). There is no selector on Home (owner, 2026-12-06); the place of a post is chosen in the composer. A reader with no country on
 * the profile gets no community posts.
 */
export function useHomeCommunity(): { community: CommunityValue } {
  const profile = useMyProfile();
  const community: CommunityValue =
    profile.data?.countryId != null ? { countryId: profile.data.countryId, regionId: profile.data.regionId ?? null } : NO_COMMUNITY;
  return { community };
}
