import { useState } from 'react';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { sportIdForKey } from '@/features/feed/sportIdMap';
import { NO_COMMUNITY, type CommunityValue } from '@/shared/lib/community';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { PostTarget } from '@/features/feed/types';

/**
 * FEED-13 / FEED-16: the sport and the community of the post being written in a personal composer (Home Feed, the profile Posts tab).
 *
 * Both are *derived defaults with the author's own override on top* (the same shape as the Join Group dialog's filters): the sport follows the
 * page's sport pill and the community follows the author's profile country and region, until the author picks or clears one. Clearing is a choice
 * too (the override is `null`), so a cleared chip stays cleared. After a post is sent both go back to following their defaults.
 *
 * What is sent: the sport when there is one; the community only together with a sport, because the server refuses a target on a sportless post.
 * A region is only ever sent with its country.
 */
export function usePostComposerTarget(activeSport: SportKey | 'all', sportProfiles: SportProfile[]) {
  const profile = useMyProfile();
  const [sportOverride, setSportOverride] = useState<SportKey | null | undefined>(undefined);
  const [communityOverride, setCommunityOverride] = useState<CommunityValue | undefined>(undefined);

  const wanted: SportKey | null = sportOverride !== undefined ? sportOverride : activeSport === 'all' ? null : activeSport;
  // A sport whose profile was deactivated (or removed) is no sport: the sport chip already reads empty for it, so the location chip must too, and
  // nothing may be sent for it (the server accepts only a sport the author holds an active profile for, B9).
  const sport: SportKey | null = wanted !== null && sportProfiles.some((profile) => profile.key === wanted) ? wanted : null;
  const fromProfile: CommunityValue =
    profile.data?.countryId != null ? { countryId: profile.data.countryId, regionId: profile.data.regionId ?? null } : NO_COMMUNITY;
  const community = communityOverride ?? fromProfile;

  const buildTarget = (): PostTarget => {
    const sportId = sport !== null ? sportIdForKey(sport) : undefined;
    if (sportId === undefined) return {};
    if (community.countryId === null) return { sportId };
    return {
      sportId,
      targetCountryId: community.countryId,
      ...(community.regionId !== null ? { targetRegionId: community.regionId } : {}),
    };
  };

  return {
    sportPicker: { options: sportProfiles, value: sport, onChange: setSportOverride },
    communityPicker: { value: community, onChange: setCommunityOverride, home: fromProfile },
    buildTarget,
    reset: () => {
      setSportOverride(undefined);
      setCommunityOverride(undefined);
    },
  };
}
