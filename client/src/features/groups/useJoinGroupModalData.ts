import { useCallback, useMemo, useState } from 'react';
import { useJoinGroup } from '@/features/feed/hooks/useJoinGroup';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { useMyProfile } from '@/features/profile/useMyProfile';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey } from '@/shared/types/sport';
import type { SuggestedGroupsViewModel } from './components/SuggestedGroupsList';
import { useSuggestedGroupsData } from './useSuggestedGroupsData';

/**
 * JoinGroupModal's data boundary (FEED-5; GRP-6 the multi-select sport filter; CLIENT-GROUP-DISCOVERY-1 moved it onto
 * `GET /api/groups/suggested`, the endpoint of the Groups page's "Groups you may want to join" section; the sport filter became one Sport
 * dropdown of every active sport). It owns the search text, the sport filter and the place filter, composes the real hooks it needs, so JoinGroupModal itself stays presentational and controlled.
 *
 * **The dialog opens on the suggestions** (the keyword is empty): the same list, the same cards and the same server order as the section.
 * Typing a name and submitting (Enter or Search) sends it as the `keyword`; the sport and place filters apply as soon as they change. The
 * suggestion rules hold for a search too (the server leaves out groups you are in or have asked), so there are no "member" or "pending" rows.
 *
 * `isOpen` gates the query (the modal stays mounted between opens). The filters are **derived, not seeded**: the defaults are the page's active
 * sport (`lockedSport`; none = every sport) and the user's own place (their region and country from the profile; the server uses the narrower),
 * and what the user picks in the dialog overrides them until it closes. Deriving them (rather than copying them into state once) means a sport
 * the page resolves a moment after the dialog opens is still the default. The query waits for the profile to settle (loaded, or failed), so the
 * first request is never an unfiltered one that the place default would immediately replace.
 */
export function useJoinGroupModalData(
  lockedSport: SportKey | null,
  isOpen: boolean,
  /** CLIENT-ERR-5: called with a request failure that has a server code the client has copy for;
   * the page shows it in `GroupActionErrorDialog` (a pop-up with "Got it"), and `isRequestError`
   * stays false for it. Uncoded failures keep the modal's inline "Couldn't send the request"
   * line. The suggestions reload on settle either way (`useJoinGroup` invalidates the feed keys). */
  onCodedError?: (error: unknown) => void,
  /** Called before a request is sent; return true when it took the request over (the page's sport gate opened the add-sport or reactivate
   * dialog first and sends the request itself once the profile is active), so nothing is sent here. */
  beforeAskToJoin?: (group: SuggestedGroup) => boolean,
) {
  const [inputValue, setInputValue] = useState('');
  const [submittedKeyword, setSubmittedKeyword] = useState('');
  // The user's own choices; `undefined` = not touched, so the default applies. Closing the dialog drops them (state adjusted while rendering, the
  // React-sanctioned reset), so the next open starts from the defaults again.
  const [sportOverride, setSportOverride] = useState<SportKey | null | undefined>(undefined);
  const [placeOverride, setPlaceOverride] = useState<{ countryId: number | null; regionId: number | null } | undefined>(undefined);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) {
      setSportOverride(undefined);
      setPlaceOverride(undefined);
    }
  }

  const profile = useMyProfile();
  const isProfileSettled = profile.data !== undefined || profile.isError;
  const sport = sportOverride !== undefined ? sportOverride : lockedSport;
  const place = placeOverride ?? { countryId: profile.data?.countryId ?? null, regionId: profile.data?.regionId ?? null };

  const sportKeys = useMemo<SportKey[]>(() => (sport !== null ? [sport] : []), [sport]);
  const data = useSuggestedGroupsData(
    { sportKeys, keyword: submittedKeyword, countryId: place.countryId, regionId: place.regionId },
    isOpen && isProfileSettled,
  );
  const joinMutation = useJoinGroup();

  const submitSearch = useCallback(() => setSubmittedKeyword(inputValue.trim()), [inputValue]);
  // GRP-1: opening the modal from GroupDiscoveryPanel's shared "Group name or invite code" input — sets both pieces of state directly from
  // the typed value rather than `setInputValue` + `submitSearch()`, which would read the stale pre-update `inputValue` from this render's closure.
  const openSearch = useCallback((query: string) => {
    setInputValue(query);
    setSubmittedKeyword(query.trim());
  }, []);
  const requestToJoin = useCallback(
    (group: SuggestedGroup) => {
      if (beforeAskToJoin?.(group) === true) return;
      joinMutation.mutate(
        { groupName: group.groupName },
        {
          onError: (error) => {
            if (onCodedError !== undefined && getCodedErrorMessage(error) !== undefined) onCodedError(error);
          },
        },
      );
    },
    [joinMutation, onCodedError, beforeAskToJoin],
  );
  const isRequestCodedError = onCodedError !== undefined && getCodedErrorMessage(joinMutation.error) !== undefined;

  const suggestions: SuggestedGroupsViewModel = {
    groups: data.groups,
    // Until the profile is known the list is loading, not empty.
    isLoading: data.isLoading || (isOpen && !isProfileSettled),
    isError: data.isError,
    onRetry: data.retry,
    hasMore: data.hasMore,
    onLoadMore: data.loadMore,
    isLoadingMore: data.isLoadingMore,
    isLoadMoreError: data.isLoadMoreError,
    requestingGroupName: joinMutation.isPending ? (joinMutation.variables?.groupName ?? null) : null,
    onAskToJoin: requestToJoin,
  };

  return {
    inputValue,
    setInputValue,
    submitSearch,
    openSearch,
    sport,
    setSport: setSportOverride,
    place,
    setPlace: setPlaceOverride,
    suggestions,
    isRequestError: joinMutation.isError && !isRequestCodedError,
  };
}
