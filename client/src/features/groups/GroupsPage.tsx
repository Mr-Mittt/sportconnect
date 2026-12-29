import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { useCancelJoinRequest } from '@/features/feed/hooks/useCancelJoinRequest';
import { useCreateGroup } from '@/features/feed/hooks/useCreateGroup';
import { useApplyGroupPictures } from './useApplyGroupPictures';
import { useDeleteGroup } from '@/features/feed/hooks/useDeleteGroup';
import { useJoinRequests } from '@/features/feed/hooks/useJoinRequests';
import { useJoinGroup } from '@/features/feed/hooks/useJoinGroup';
import type { JoinRequest, SuggestedGroup } from '@/features/feed/types';
import { useLeaveGroup } from '@/features/feed/hooks/useLeaveGroup';
import { usePost } from '@/features/feed/hooks/usePost';
import { usePostErrorGuard } from '@/features/feed/postErrors';
import { useUpdateGroup } from '@/features/feed/hooks/useUpdateGroup';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { usePlaceName } from '@/shared/hooks/usePlaceName';
import { sportIdForKey, sportKeyForId } from '@/features/feed/sportIdMap';
import { usePostMentionSource } from '@/features/feed/hooks/usePostMentionSource';
import { useCommentsData } from '@/features/feed/useCommentsData';
import { useHashtagResultsData } from '@/features/feed/useHashtagResultsData';
import { CreateSessionModal } from '@/features/session/components/CreateSessionModal';
import { SessionDetailModal } from '@/features/session/components/SessionDetailModal';
import { SessionDiscoverModal } from '@/features/session/components/SessionDiscoverModal';
import { useSessionParticipationAction } from '@/features/session/hooks/useSessionParticipationAction';
import { useCreateSessionModalData } from '@/features/session/useCreateSessionModalData';
import { useGroupSessionShortcutData } from '@/features/session/useGroupSessionShortcutData';
import { useDiscoverModalData } from '@/features/session/useDiscoverModalData';
import { AddSportIntroDialog } from '@/shared/components/AddSportIntroDialog';
import { AddSportModal } from '@/shared/components/AddSportModal';
import { CommentSection } from '@/shared/components/CommentSection';
import { CreatePostForm } from '@/shared/components/CreatePostForm';
import { Feed } from '@/shared/components/Feed';
import { HashtagPostsModal } from '@/shared/components/HashtagPostsModal';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { PhoneChatSheet } from '@/shared/components/PhoneChatSheet';
import { SportSwitcher } from '@/shared/components/SportSwitcher';
import { RailLeaderboard } from '@/features/leaderboard/components/RailLeaderboard';
import { UpcomingMatches } from '@/shared/components/UpcomingMatches';
import { UpdateBroadcastConfirmDialog } from '@/shared/components/UpdateBroadcastConfirmDialog';
import { useAddSportProfile } from '@/shared/hooks/useAddSportProfile';
import { NoSportsToAddDialog } from '@/shared/components/NoSportsToAddDialog';
import { useAddSportLauncher } from '@/shared/hooks/useAddSportLauncher';
import { useResumableSports } from '@/shared/hooks/useResumableSports';
import { useResolvedActiveSport } from '@/shared/hooks/useResolvedActiveSport';
import { useInactiveSportPillSelect } from '@/shared/hooks/useInactiveSportPillSelect';
import { useInactiveSportNudgeStore } from '@/app/inactiveSportNudgeStore';
import { ReactivateSportNudgeDialog } from '@/shared/components/ReactivateSportNudgeDialog';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useSportProfiles } from '@/shared/hooks/useSportProfiles';
import { useAnchorBottom, ModalAnchorProvider } from '@/shared/lib/modalAnchor';
import { cn } from '@/shared/lib/utils';
import { getApiError, getErrorMessage } from '@/shared/lib/apiError';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { getPageAccessNoSportsPrompt } from '@/shared/lib/noSportsPrompt';
import { getSportLabel, getSportProfileConfig } from '@/shared/lib/sportProfileConfig';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { CreateGroupModal } from './components/CreateGroupModal';
import { DeleteGroupConfirmDialog } from './components/DeleteGroupConfirmDialog';
import { GroupChatTab } from './components/GroupChatTab';
import { GroupCoverBanner } from './components/GroupCoverBanner';
import { GroupCoverBannerPlaceholder } from './components/GroupCoverBannerPlaceholder';
import { GroupDiscoveryPanel } from './components/GroupDiscoveryPanel';
import { GroupActionErrorDialog } from './components/GroupActionErrorDialog';
import { GroupMembersTab } from './components/GroupMembersTab';
import { GroupSettingsTab } from './components/GroupSettingsTab';
import { GroupSpaceSwitcher } from './components/GroupSpaceSwitcher';
import { GroupSessionShortcut } from './components/GroupSessionShortcut';
import { GroupSessionsTab } from './components/GroupSessionsTab';
import { GroupStatisticsTab } from './statistics/components/GroupStatisticsTab';
import { GroupTabs, type GroupTabKey } from './components/GroupTabs';
import { InviteFriendModal } from './components/InviteFriendModal';
import { JoinGroupModal } from './components/JoinGroupModal';
import { DeclineJoinRequestDialog } from './components/DeclineJoinRequestDialog';
import { RejectInvitationConfirmDialog } from './components/RejectInvitationConfirmDialog';
import { SettingsUnsavedChangesDialog } from './components/SettingsUnsavedChangesDialog';
import { useGroupInvitationsData } from './useGroupInvitationsData';
import { useGroupMembersTabData } from './useGroupMembersTabData';
import { useGroupsPageData } from './useGroupsPageData';
import { useInviteFriendModalData } from './useInviteFriendModalData';
import { useJoinGroupModalData } from './useJoinGroupModalData';
import { useSuggestedGroupsData } from './useSuggestedGroupsData';
import { useSettingsUnsavedGuard } from './useSettingsUnsavedGuard';
import { selectAnyPartDirty, useSettingsDirtyStore, type CheckTarget } from '@/app/settingsDirtyStore';
import { useGroupSessionsConfigData } from './sessionConfig/useGroupSessionsConfigData';
import { useGroupStatisticsSetting } from './sessionConfig/useGroupStatisticsSetting';
import { useGroupStatsResetSetting } from './sessionConfig/useGroupStatsResetSetting';
import { GroupFundTab } from './fund/components/GroupFundTab';
import { isFundTabVisible } from './fund/fundTabVisible';
import { useGroupFundSetting } from './fund/useGroupFundSetting';
import { displayNameOf } from '@/shared/lib/displayName';

// Callback-only entry points with no destination yet — same "affordance
// exists, destination doesn't yet" pattern as HF-3/HF-4/HF-7's other no-ops.
// Hashtag click-through is real now (FEED-6, via HashtagPostsModal).
const noop = () => {};

/** CLIENT-MOBILE-SUPPORT-3: the least height (rem) of the Chat tab's frame; on a screen too short for it the page scrolls instead of freezing. */
const CHAT_BOX_MIN_HEIGHT_REM = 20;

/**
 * Groups page (FEED-4, rail + create/join FEED-5) — the actual home of
 * "which space am I looking at": personal-vs-group switching that the
 * ticket's spec describes lives here, not inline on Home Feed (user
 * decision). Reached via NavTabs' existing "Groups" destination (previously
 * a ComingSoonPage stub).
 *
 * activeSport is read from this page's own `groupsPageStore` — independent
 * of Home Feed's `homeFeedStore` (2026-07-25 decision, reversing FEED-4's
 * original single shared store, which let switching sport on one page
 * silently affect the other). GroupSpaceSwitcher's group list is filtered to
 * that sport (a group is 1:1 with a sport, so this is exact). CreatePostForm
 * only renders when a specific group is selected — "All" has no single
 * group to post into.
 *
 * The right rail (UpcomingMatches → the leaderboard card, CLIENT-SESSION-71; was TrendingHashtags → GroupBroadcasts, FEED-5
 * user decision) is identical to Home Feed's — same shared components and
 * hooks, not a group-scoped variant. Hashtags (FEED-6) and broadcasts
 * (FEED-7) are real now; upcomingMatches stays mock (no matches backend).
 *
 * Hashtag click-through opens `HashtagPostsModal` via page-local
 * `activeHashtag` state, same pattern as `HomeFeedPage` — clicking a post's
 * comment icon while it's open closes it first and opens `CommentSection`.
 *
 * FEED-7: `CreatePostForm`'s "Broadcast" toggle only appears when
 * `canBroadcast` (the selected group's owner/admin). Submitting with it on
 * either creates a new `GROUP_BROADCAST` post, or — if the group already has
 * one active (the backend caps at one per group) — opens
 * `UpdateBroadcastConfirmDialog` instead of letting the create call 400;
 * confirming updates the existing broadcast's content in place (user
 * decision). `pendingBroadcastContent !== null` doubles as that dialog's
 * open state, same `activeCommentsPostId`-style convention already used here.
 */
export function GroupsPage() {
  const { t } = useTranslation('groups');
  const isDesktop = useMinWidth(768);
  const navigate = useNavigate();
  const storedSport = useGroupsPageStore((state) => state.activeSport);
  const setActiveSport = useGroupsPageStore((state) => state.setActiveSport);
  // CLIENT-SESSION-42: no "All" pill; the first held sport until the user picks one. `'all'` below only means "this caller has no sport profile".
  const resolvedSport = useResolvedActiveSport(storedSport, setActiveSport);
  const activeSport: SportKey | 'all' = resolvedSport ?? 'all';
  // FEED-12: page-local only, unlike HomeFeedPage's URL-driven version —
  // navigating away to `/posts/:id` would unmount this page (and its
  // selected-group state) since that route renders HomeFeedPage, not this
  // one. Still benefits from usePost below (avoids the fragile feed-cache
  // lookup this used to do), just without the URL/deep-link piece.
  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);
  // Which hashtag's results modal is open — same page-local UI-state
  // reasoning as activeCommentsPostId (FEED-6). Split into two pieces
  // deliberately: `activeHashtag` also drives useHashtagResultsData's query
  // and must stay set (so its cached posts survive) even while the modal is
  // visually hidden mid-transition to CommentSection — only `isHashtagModalOpen`
  // controls the Dialog's actual visibility. Clearing `activeHashtag` too
  // (i.e. tearing down the query) at the same time as opening comments would
  // make usePost's own findPostInFeedCaches initialData seed (which scans
  // this same query) see an empty list in that same render (a real bug this
  // shape avoids).
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [isHashtagModalOpen, setIsHashtagModalOpen] = useState(false);
  // Holds the composer's content while UpdateBroadcastConfirmDialog is open
  // (the group already has an active broadcast) — null both before and
  // after (doubles as the dialog's isOpen), same convention as
  // activeCommentsPostId (FEED-7).
  const [pendingBroadcastContent, setPendingBroadcastContent] = useState<string | null>(null);
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  // GRP-1: whatever was typed into GroupDiscoveryPanel's shared input when
  // "Create Group" was clicked — pre-fills CreateGroupModal's name field.
  const [pendingCreateGroupName, setPendingCreateGroupName] = useState('');
  const [isJoinGroupOpen, setIsJoinGroupOpen] = useState(false);
  const [isAddSportOpen, setIsAddSportOpen] = useState(false);
  // GRP-3: Members tab's "Invite friend". GRP-4: search/invite state now
  // lives in useInviteFriendModalData below (re-seeded per open via its own
  // ref, same as useJoinGroupModalData) — no more key-remount trick.
  const [isInviteFriendOpen, setIsInviteFriendOpen] = useState(false);
  const [inviteFriendQuery, setInviteFriendQuery] = useState('');
  // GRP-1: which of the per-group tabs is showing. Kept in `groupsPageStore` (persisted to `sessionStorage`, so a reload stays on
  // the same tab) and reset to 'posts' by the store whenever `selectedGroupId` changes (`selectGroup`, via
  // `selectGroupAndShowPosts` below), rather than via an effect, per React's own guidance to avoid synchronous setState-in-effect.
  const activeGroupTab = useGroupsPageStore((state) => state.activeGroupTab);
  const setActiveGroupTab = useGroupsPageStore((state) => state.setActiveGroupTab);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  // CLIENT-ERR-5: the failure of a join-request / invitation list action (accept, decline, approve,
  // reject, cancel), shown in GroupActionErrorDialog. Held as the raw error and localized at render
  // so a locale switch while it is open is picked up; null = closed.
  const [actionError, setActionError] = useState<{ error: unknown } | null>(null);
  const showActionError = (error: unknown) => {
    // A cancelled request is not a failure, and a 401 is owned by the silent-refresh flow.
    const { canceled, category } = getApiError(error);
    if (canceled || category === 'UNAUTHENTICATED') return;
    setActionError({ error });
  };
  // Bumped on every open (not close) — remounts CreateGroupModal/AddSportModal
  // so their internal form field state starts fresh each time, without an
  // effect calling setState. JoinGroupModal/InviteFriendModal don't need
  // this — their search state lives in useJoinGroupModalData/
  // useInviteFriendModalData below, not in the components themselves.
  const [createGroupOpenCount, setCreateGroupOpenCount] = useState(0);
  const [addSportOpenCount, setAddSportOpenCount] = useState(0);
  // GRP-8 part 2: which received invitation is mid-reject — doubles as
  // RejectInvitationConfirmDialog's open state, same convention as
  // pendingBroadcastContent.
  const [rejectingInvitationId, setRejectingInvitationId] = useState<number | null>(null);
  // CLIENT-GROUP-NOTIF-2: the join request whose Decline is waiting for the owner's optional reason (open state of DeclineJoinRequestDialog).
  const [decliningJoinRequest, setDecliningJoinRequest] = useState<JoinRequest | null>(null);
  // GRP-8 part 5: an invitation whose accept is paused pending the invitee
  // adding the group's sport to their own profile first. `step` tracks which
  // of the two dialogs (the plain-copy intro, then AddSportModal itself) is
  // currently showing — doubles as both dialogs' open state.
  const [sportGate, setSportGate] = useState<{
    sportKey: SportKey;
    step: 'intro' | 'form';
    /** What runs once the profile exists: accept the invitation (GRP-8), or send the join request (CLIENT-GROUP-DISCOVERY-1). */
    then: { kind: 'accept'; invitationId: number } | { kind: 'join'; groupName: string };
  } | null>(null);
  // CLIENT-GROUP-DISCOVERY-1: "Ask to join" for a group whose sport the user has a deactivated profile for: the reactivate nudge first (the join
  // request goes out once it is reactivated; closing it cancels the request). `null` = closed.
  const [joinReactivate, setJoinReactivate] = useState<{ groupName: string; sportKey: SportKey } | null>(null);
  // GroupsPage renders behind ProtectedRoute (AUTH-4), so user is guaranteed
  // non-null here — same guarantee HomeFeedPage already relies on.
  const user = useAuthStore((state) => state.user)!;
  const {
    data,
    selectedGroupId,
    selectGroup,
    isLoading,
    isError,
    toggleLike,
    toggleLikeForPost,
    deletePost,
    createPost,
    isCreatingPost,
    isCreatePostError,
    createPostError,
    canBroadcast,
    activeBroadcastForSelectedGroup,
    updateBroadcast,
    isUpdatingBroadcast,
    isBroadcastUpdateError,
    broadcastUpdateError,
    resetBroadcastUpdate,
    currentUserId,
    hasMorePosts,
    isFetchingMorePosts,
    fetchMorePosts,
    isLoadMorePostsError,
    retryPosts,
    isGroupsLoading,
    isGroupsError,
    retryGroups,
  } = useGroupsPageData();
  const { resumableProfiles, inactiveSports } = useResumableSports();
  // SPORT-10 §2e: opening a group linked to a deactivated sport prompts a reactivate nudge
  // (once per group per session). `null` = closed.
  const [groupSportNudge, setGroupSportNudge] = useState<{
    groupId: number;
    sportKey: SportKey;
  } | null>(null);
  const isGroupNudgeDeferred = useInactiveSportNudgeStore((state) => state.isGroupDeferred);
  const deferGroupNudge = useInactiveSportNudgeStore((state) => state.deferGroup);

  // GRP-1: every place that changes which group is selected also resets the
  // per-group tab back to Posts — a stale Settings/Chat selection from a
  // previously viewed group would be confusing to land on.
  const selectGroupAndShowPosts = (groupId: number | null, groupSportId?: number | null) => {
    selectGroup(groupId, groupSportId ?? undefined);
    setActiveGroupTab('posts');
    // §2e: this group's sport is one the caller has deactivated → nudge (unless deferred).
    if (groupId !== null && groupSportId != null) {
      const key = sportKeyForId(groupSportId);
      if (
        key !== undefined &&
        inactiveSports.some((s) => s.key === key) &&
        !isGroupNudgeDeferred(groupId)
      ) {
        addSportMutation.reset();
        setGroupSportNudge({ groupId, sportKey: key });
      }
    }
  };
  // GRP-2: unsaved GroupSettings-toggle draft, Save, and the leave-guard
  // (tab/group switch here; in-app nav + browser close/refresh inside the
  // hook itself). `guard()` below wraps every action that would navigate
  // away from the currently viewed Settings tab.
  // CLIENT-SESSION-62: the Statistics and Ranking parts report their unsaved changes to one registry; they count as leaving with unsaved changes.
  const anyPartDirty = useSettingsDirtyStore(selectAnyPartDirty);
  const settingsGuard = useSettingsUnsavedGuard(
    selectedGroupId ?? undefined,
    activeGroupTab === 'settings',
    anyPartDirty,
  );
  // CLIENT-GROUP-SESSION-4: the Sessions section of the settings tab (regular sessions ON/OFF, the mode, the configurations); each action saves at once.
  const sessionsConfig = useGroupSessionsConfigData(
    selectedGroupId ?? undefined,
    activeGroupTab === 'settings',
    data.groups.find((group) => group.id === selectedGroupId)?.sportId,
  );
  // CLIENT-SESSION-60: the "Statistics and leaderboard" section of the settings tab (one switch, saved at once; hidden while the group's sport has statistics off).
  const statisticsSetting = useGroupStatisticsSetting(
    selectedGroupId ?? undefined,
    activeGroupTab === 'settings',
  );
  // CLIENT-SESSION-82: the leaderboard-reset row of the same section (a date from the group's creation day to today, in the group's timezone).
  const statsReset = useGroupStatsResetSetting(
    data.groups.find((group) => group.id === selectedGroupId),
    activeGroupTab === 'settings',
  );
  // CLIENT-SESSION-62: the Leaderboard's "Change" opens the Settings tab on the ranking part of the board's kind.
  const statsFocusPart = useGroupsPageStore((state) => state.statsFocusPart);
  const requestStatsFocus = useGroupsPageStore((state) => state.requestStatsFocus);
  const clearStatsFocus = useGroupsPageStore((state) => state.clearStatsFocus);
  // CLIENT-GROUP-FUND-1: the group fund's state (read for the selected group even while the Fund tab is closed: it decides whether the tab shows) and the settings section's data.
  const fundSetting = useGroupFundSetting(selectedGroupId ?? undefined, true, activeGroupTab === 'settings' || activeGroupTab === 'fund');
  const fundFocus = useGroupsPageStore((state) => state.fundFocus);
  const requestFundFocus = useGroupsPageStore((state) => state.requestFundFocus);
  const clearFundFocus = useGroupsPageStore((state) => state.clearFundFocus);
  // "Check unsaved changes" in the leave dialog: stay, open the first part with unsaved changes and make its box blink.
  // The dialog speaks of the season when the season form is the only thing with unsaved changes.
  const dirtyParts = useSettingsDirtyStore((state) => state.dirty);
  const seasonOnlyUnsaved =
    dirtyParts.seasonForm &&
    !dirtyParts.groupGeo &&
    !dirtyParts.statistics &&
    !dirtyParts.rankingSingle &&
    !dirtyParts.rankingPair &&
    !settingsGuard.hasSettingsChanges &&
    !settingsGuard.hasInfoChanges;
  const checkUnsavedChanges = () => {
    settingsGuard.cancelLeave();
    const dirty = useSettingsDirtyStore.getState().dirty;
    const target: CheckTarget | null = dirty.seasonForm
      ? 'seasonForm'
      : dirty.groupGeo
      ? 'groupGeo'
      : settingsGuard.hasSettingsChanges
      ? 'permission'
      : dirty.statistics
        ? 'statistics'
        : dirty.rankingSingle
          ? 'rankingSingle'
          : dirty.rankingPair
            ? 'rankingPair'
            : settingsGuard.hasInfoChanges
              ? 'general'
              : null;
    if (target === null) return;
    // the season form is on screen already (the Statistics tab): staying is enough, and its card blinks
    if (target === 'seasonForm') {
      useSettingsDirtyStore.getState().blink(target);
      return;
    }
    if (target === 'groupGeo') useSettingsDirtyStore.getState().requestOpen('general');
    else if (target === 'permission' || target === 'general') useSettingsDirtyStore.getState().requestOpen(target);
    else requestStatsFocus(target);
    useSettingsDirtyStore.getState().blink(target);
  };
  const guardedSetActiveGroupTab = (tab: GroupTabKey) =>
    settingsGuard.guard(() => setActiveGroupTab(tab));
  // CLIENT-SESSION-71: the right rail's leaderboard card "See all" opens the group's Statistics tab on its Leaderboard pill. The tab starts on it through
  // `initialSegment`; a new `nonce` remounts the tab, so it also works when the tab is already open. Choosing a tab by hand forgets it.
  const [statsStart, setStatsStart] = useState<{ nonce: number } | null>(null);
  const openGroupLeaderboard = () => {
    setStatsStart((current) => ({ nonce: (current?.nonce ?? 0) + 1 }));
    guardedSetActiveGroupTab('statistics');
  };
  const guardedSelectGroupAndShowPosts = (groupId: number | null, groupSportId?: number | null) =>
    settingsGuard.guard(() => selectGroupAndShowPosts(groupId, groupSportId));
  const commentsData = useCommentsData(activeCommentsPostId ?? '', activeCommentsPostId !== null);
  const activeCommentsPostQuery = usePost(
    activeCommentsPostId ?? '',
    activeCommentsPostId !== null,
  );
  const { hideComments } = usePostErrorGuard(
    [activeCommentsPostQuery.error, commentsData.error],
    () => setActiveCommentsPostId(null),
  );
  const hashtagResultsData = useHashtagResultsData(activeHashtag, activeHashtag !== null);
  const createGroupMutation = useCreateGroup(currentUserId);
  const applyGroupPictures = useApplyGroupPictures();
  const addSportMutation = useAddSportProfile(currentUserId);
  const askToJoinMutation = useJoinGroup();
  const inactiveSportPill = useInactiveSportPillSelect({
    userId: currentUserId,
    onSelectSport: (key) => guardedSetActiveSport(key),
  });

  // Zero-sport-profile gate on page access (not just on create/join a match — see
  // CreateSessionModal/SessionDiscoverModal's own inline gate for that): a caller who lands here
  // with no sport profile at all gets the same AddSportModal the SportSwitcher's own "+" pill
  // opens, prompted automatically once (not on every render/refetch, and not re-shown just
  // because they close it — `hasAutoPromptedAddSportRef` latches after the first prompt) — with
  // the same funny copy the create/join gates use, via `addSportPromptMessage` (cleared when the
  // "+" pill opens the modal manually instead, so that open stays plain).
  // `useSportProfiles()` here is a second subscription to the same query `data.sportProfiles`
  // already comes from (deduped by TanStack Query, not a second request) — needed for its own
  // `isLoading`, which `useGroupsPageData` doesn't expose separately.
  const sportProfilesQuery = useSportProfiles();
  const hasAutoPromptedAddSportRef = useRef(false);
  // Latched synchronously (not effect-derived) the moment `handleAcceptInvitation` below engages
  // GRP-8 part 5's own sport gate — guards the auto-prompt effect against a real race: accepting
  // that invitation transiently drives `invitations.length` to 0 before the sport-profiles query
  // refetches to reflect the newly added sport, and an effect keyed on that data alone would
  // re-fire the generic prompt on top of the flow that just handled it. A ref set at the actual
  // decision point sidesteps that instead of trying to infer it from query timing.
  const hasEngagedInvitationSportGateRef = useRef(false);
  const [addSportPromptMessage, setAddSportPromptMessage] = useState<string | undefined>(undefined);

  const lockedSport = activeSport !== 'all' ? activeSport : null;
  // CLIENT-GROUP-DISCOVERY-1: "Ask to join" needs an ACTIVE profile for the group's sport (owner, 2026-12-04). A sport the user has no profile for
  // opens the add-sport intro and form first; one whose profile is deactivated opens the reactivate nudge; the join request goes out when that
  // succeeds. Returns true when it took the request over (nothing is sent now). A sport the client does not map yet is not gated (the same
  // "unknown sport, don't block" precedent as the invitation gate).
  const sendJoinRequest = (groupName: string) => askToJoinMutation.mutate({ groupName }, { onError: showActionError });
  const gateAskToJoin = (group: SuggestedGroup): boolean => {
    const key = sportKeyForId(group.sportId);
    if (key === undefined || data.sportProfiles.some((sport) => sport.key === key)) return false;
    addSportMutation.reset();
    if (inactiveSports.some((sport) => sport.key === key)) {
      setJoinReactivate({ groupName: group.groupName, sportKey: key });
    } else {
      hasEngagedInvitationSportGateRef.current = true;
      setSportGate({ sportKey: key, step: 'intro', then: { kind: 'join', groupName: group.groupName } });
    }
    return true;
  };
  const joinGroupModalData = useJoinGroupModalData(lockedSport, isJoinGroupOpen, showActionError, gateAskToJoin);
  // GRP-4
  const inviteFriendModalData = useInviteFriendModalData(
    selectedGroupId ?? undefined,
    isInviteFriendOpen,
    inviteFriendQuery,
    showActionError,
  );

  const sportsByKey = useMemo(
    () =>
      Object.fromEntries(data.sportProfiles.map((sport) => [sport.key, sport])) as Record<
        SportKey,
        SportProfile
      >,
    [data.sportProfiles],
  );
  const sportCatalog = useSportCatalog();
  const availableSports = useMemo(
    () =>
      sportCatalog.data
        .map((sport) => sport.key)
        .filter((key) => !data.sportProfiles.some((sport) => sport.key === key)),
    [sportCatalog.data, data.sportProfiles],
  );

  // The Join Group dialog's Sport select: every active sport of the catalog, not only the user's own profiles.
  const sportOptions = useMemo(
    () => sportCatalog.data.map((entry) => ({ key: entry.key, label: getSportLabel(entry.key, entry.name) })),
    [sportCatalog.data],
  );

  // GRP-1: the full selected Group (cover banner, Settings tab) — found in
  // `data.groups`, which is sport-filtered by this page's own `activeSport`
  // (`groupsPageStore`, independent of Home Feed's — 2026-07-25 decision).
  // Since only this page's own actions ever write to `activeSport` now
  // (`selectGroup`'s derivation, or `guardedSetActiveSport`'s explicit
  // deselect below), the two never drift apart — `data.groups` is
  // guaranteed to contain the selection whenever one exists.
  const selectedGroup = data.groups.find((group) => group.id === selectedGroupId) ?? null;
  // CLIENT-GROUP-FUND-1: every member sees the Fund tab while the fund is on, only the owner and admins while it is off.
  const showFundTab = selectedGroup !== null && isFundTabVisible(fundSetting.fund, selectedGroup.currentUserRole);
  // A stored or open Fund tab that is no longer allowed (the fund was switched off, the role changed) falls back to Posts once the state is known.
  const isFundTabStale = activeGroupTab === 'fund' && fundSetting.fund !== undefined && !showFundTab;
  useEffect(() => {
    if (isFundTabStale) setActiveGroupTab('posts');
  }, [isFundTabStale, setActiveGroupTab]);
  const selectedGroupSportKey =
    selectedGroup !== null ? sportKeyForId(selectedGroup.sportId) : undefined;
  const selectedGroupSport =
    selectedGroupSportKey !== undefined ? sportsByKey[selectedGroupSportKey] : undefined;
  // GRP-11: a group is selected (e.g. handed off from Home Feed's `goToGroup`) but the groups list
  // hasn't produced it — still loading or failed. `selectedGroup === null` alone can't tell this
  // apart from "nothing selected", so without this the discovery panel flashes in the meantime.
  // The store's own `selectedGroupSportId` (set alongside the id) is known before the list is.
  const pendingSelectionSportId = useGroupsPageStore((state) => state.selectedGroupSportId);
  const isSelectionPending =
    selectedGroupId !== null && selectedGroup === null && (isGroupsLoading || isGroupsError);
  const pendingSelectionSportKey =
    pendingSelectionSportId !== null ? sportKeyForId(pendingSelectionSportId) : undefined;
  const pendingSelectionSport =
    pendingSelectionSportKey !== undefined ? sportsByKey[pendingSelectionSportKey] : undefined;
  // Switching the sport pill can make the currently open group no longer
  // make sense to keep showing — either because "All" was picked (no single
  // group belongs to "All"), or because a different, incompatible sport was
  // picked. Routed through the existing unsaved-Settings-changes guard, same
  // as every other action that can navigate away from a group's Settings
  // tab, so a pending draft isn't discarded silently.
  const guardedSetActiveSport = (sport: SportKey) =>
    settingsGuard.guard(() => {
      setActiveSport(sport);
      const stillCompatible = selectedGroup !== null && sport === selectedGroupSportKey;
      if (selectedGroup !== null && !stillCompatible) {
        selectGroup(null);
      }
    });

  // GRP-3
  const membersTabData = useGroupMembersTabData(
    selectedGroup?.id,
    activeGroupTab === 'members',
    selectedGroup?.currentUserRole ?? null,
    showActionError,
  );

  // GRP-7/GRP-8 part 1: accepting an invitation lands the user straight in
  // the newly joined group, sport pill included. GroupInvitationResponse now
  // carries sportId (B15), so this calls selectGroupAndShowPosts with both
  // ids directly — same shape as every other selection call site — instead
  // of GRP-7's original setActiveSport('all')-then-select detour (that
  // workaround existed only because the invitation carried no sportId yet).
  const groupInvitationsData = useGroupInvitationsData(
    currentUserId,
    selectedGroup === null,
    (groupId, sportId) => selectGroupAndShowPosts(groupId, sportId),
    showActionError,
  );

  // Zero-sport-profile gate on page access (not just on create/join a match — see
  // CreateSessionModal/SessionDiscoverModal's own inline gate for that): a caller who lands here
  // with no sport profile at all gets the same AddSportModal the SportSwitcher's own "+" pill
  // opens, prompted automatically once (not on every render/refetch, and not re-shown just
  // because they close it — `hasAutoPromptedAddSportRef` latches after the first prompt) — with
  // the same funny copy the create/join gates use, via `addSportPromptMessage` (cleared when the
  // "+" pill opens the modal manually instead, so that open stays plain). Skipped entirely while
  // there's a pending received invitation to show instead, or once the invitee has ever engaged
  // GRP-8 part 5's own sport gate (`hasEngagedInvitationSportGateRef`, latched in
  // `handleAcceptInvitation` below) — that gate already owns the moment for whichever sport the
  // invitation is for, and this generic prompt racing it would either steal focus from the
  // Invitations section or open a redundant, wrongly-defaulted AddSportModal on top of it.
  useEffect(() => {
    if (
      hasAutoPromptedAddSportRef.current ||
      hasEngagedInvitationSportGateRef.current ||
      !sportProfilesQuery.isReady ||
      sportProfilesQuery.data.length > 0 ||
      groupInvitationsData.isLoading ||
      groupInvitationsData.invitations.length > 0
    ) {
      return;
    }
    hasAutoPromptedAddSportRef.current = true;
    setAddSportPromptMessage(getPageAccessNoSportsPrompt());
    setAddSportOpenCount((count) => count + 1);
    setIsAddSportOpen(true);
  }, [
    sportProfilesQuery.isReady,
    sportProfilesQuery.data.length,
    groupInvitationsData.isLoading,
    groupInvitationsData.invitations.length,
  ]);

  // GRP-8 part 3: the current user's own pending join requests — same query
  // JoinGroupModal's "already requested" badge already reads, just rendered
  // here too.
  const joinRequestsQuery = useJoinRequests(currentUserId);
  const cancelJoinRequestMutation = useCancelJoinRequest();

  // CLIENT-GROUP-DISCOVERY-1: "Groups you may want to join" in the All groups state. The page's active sport narrows it (none for a caller
  // with no sport profile) and so does the user's own place: their region, else their country, else none (the server takes the narrower and
  // never widens it). It loads only while the All groups panel is what is shown (not for a group, nor a pending selection of one) and once
  // the sport profiles and the user's profile are known (else the first request would go out unfiltered). "Ask to join" is the same join
  // request the Join Group dialog sends, so its coded errors show in the same dialog.
  const placeProfile = useMyProfile();
  const suggestedSportKeys = useMemo<SportKey[]>(() => (activeSport === 'all' ? [] : [activeSport]), [activeSport]);
  const myRegionId = placeProfile.data?.regionId ?? null;
  const suggestedGroupsData = useSuggestedGroupsData(
    {
      sportKeys: suggestedSportKeys,
      keyword: '',
      regionId: myRegionId,
      countryId: myRegionId === null ? (placeProfile.data?.countryId ?? null) : null,
    },
    selectedGroup === null &&
      !isSelectionPending &&
      sportProfilesQuery.isReady &&
      (placeProfile.data !== undefined || placeProfile.isError),
  );

  // GRP-8 part 5: gate accepting an invitation on the invitee already having
  // a profile for the group's sport. sportKeyForId returning undefined (an
  // invitation for a sport the client doesn't map yet) skips the gate
  // entirely and accepts directly — same "unknown sport, don't block"
  // precedent as useSportProfilesForUser's own silent drop.
  const handleAcceptInvitation = (invitationId: number) => {
    const invitation = groupInvitationsData.invitations.find(
      (candidate) => candidate.id === invitationId,
    );
    if (invitation === undefined) return;
    const sportKey = sportKeyForId(invitation.sportId);
    const hasSportProfile =
      sportKey === undefined || data.sportProfiles.some((sport) => sport.key === sportKey);
    if (!hasSportProfile && sportKey !== undefined) {
      hasEngagedInvitationSportGateRef.current = true;
      setSportGate({ sportKey, step: 'intro', then: { kind: 'accept', invitationId } });
      return;
    }
    groupInvitationsData.acceptInvitation(invitationId);
  };

  const updateGroupMutation = useUpdateGroup(currentUserId);
  // CLIENT-GROUP-GEO-1: the country and region have their own update instance, so a geo failure never shows under the Privacy switch (and the reverse).
  const updateGroupGeoMutation = useUpdateGroup(currentUserId);
  // ...and the owner's own country and region pre-fill the Create group form.
  const myProfile = useMyProfile();
  // ...and the selected group's place is the header's line under its name.
  const selectedGroupPlace = usePlaceName(selectedGroup?.countryId ?? null, selectedGroup?.regionId ?? null);
  const leaveGroupMutation = useLeaveGroup(currentUserId);
  const deleteGroupMutation = useDeleteGroup(currentUserId);

  const handleUpdatePrivacy = (isPrivate: boolean) => {
    if (selectedGroupId === null) return;
    updateGroupMutation.mutate({ groupId: selectedGroupId, payload: { isPrivate } });
  };
  const handleSaveGeo = (geo: { countryId: number; regionId: number }) => {
    if (selectedGroupId === null) return;
    updateGroupGeoMutation.mutate({ groupId: selectedGroupId, payload: geo });
  };
  const handleLeaveGroup = () => {
    if (selectedGroupId === null) return;
    leaveGroupMutation.mutate(selectedGroupId);
  };
  const handleConfirmDeleteGroup = () => {
    if (selectedGroupId === null) return;
    deleteGroupMutation.mutate(selectedGroupId, { onSuccess: () => setIsDeleteConfirmOpen(false) });
  };
  const openCreateGroup = (name: string = '') => {
    setPendingCreateGroupName(name);
    setCreateGroupOpenCount((count) => count + 1);
    setIsCreateGroupOpen(true);
  };
  // GRP-1: opening JoinGroupModal from GroupDiscoveryPanel's shared input —
  // pre-fills and, if non-empty, kicks off a search immediately rather than
  // requiring a second "Search" click.
  const openJoinGroupWithQuery = (query: string) => {
    joinGroupModalData.openSearch(query);
    setIsJoinGroupOpen(true);
  };
  // GRP-3: opening InviteFriendModal from GroupMembersTab's "find member"
  // input — same pre-fill reasoning as openJoinGroupWithQuery above.
  const openInviteFriend = (query: string) => {
    setInviteFriendQuery(query);
    setIsInviteFriendOpen(true);
  };

  // FEED-12: comes from usePost, not a feed-cache lookup — see
  // HomeFeedPage's own equivalent comment for the full reasoning.
  const activeCommentsPost = activeCommentsPostQuery.data ?? null;
  // CLIENT-GL-50 part 2: who an `@` can tag. The post box makes a post in the selected group (its members), the comments follow the open post.
  const composerMentionSource = usePostMentionSource(selectedGroupId, selectedGroupId !== null);
  const commentMentionSource = usePostMentionSource(
    activeCommentsPost?.groupId ?? null,
    activeCommentsPostId !== null,
  );
  const activeCommentsPostSportKey =
    activeCommentsPost !== null ? sportKeyForId(activeCommentsPost.sportId) : undefined;
  const activeCommentsPostSport =
    activeCommentsPostSportKey !== undefined
      ? (sportsByKey[activeCommentsPostSportKey] ?? null)
      : null;

  // Broadcasting into a group that already has one active would 400 —
  // detect it client-side and open the confirm-update dialog instead of
  // calling create (FEED-7 user decision).
  const handleSubmitPost = (content: string, options: { asBroadcast: boolean; mediaIds: string[] }) => {
    if (options.asBroadcast && activeBroadcastForSelectedGroup !== null) {
      setPendingBroadcastContent(content);
      return;
    }
    createPost(content, options);
  };

  const confirmUpdateBroadcast = () => {
    if (pendingBroadcastContent === null) return;
    updateBroadcast(pendingBroadcastContent, { onSuccess: () => setPendingBroadcastContent(null) });
  };

  const modalAnchorRef = useRef<HTMLDivElement>(null);
  const modalAnchorBottom = useAnchorBottom(modalAnchorRef);
  // Every modal on this page anchors under the group pill row specifically (user decision) —
  // separate from `modalAnchorRef` above, which still measures through the group cover banner
  // too (when one's rendered) for `groupChatBoxHeight` below; that's an unrelated sizing concern
  // (the Chat tab's box genuinely starts below the banner+tabs) and would be wrong if it moved.
  const pillRowAnchorRef = useRef<HTMLDivElement>(null);
  const pillRowAnchorBottom = useAnchorBottom(pillRowAnchorRef);

  // CLIENT-SESSION-7: UpcomingMatches' empty-state CTAs — same pattern as HomeFeedPage.
  // SPORT-5: re-read the catalogue before opening anything — see useAddSportLauncher.
  const addSportLauncher = useAddSportLauncher({
    heldSportKeys: data.sportProfiles.map((sport) => sport.key),
    onOpenPicker: () => {
      setAddSportPromptMessage(undefined);
      setAddSportOpenCount((count) => count + 1);
      setIsAddSportOpen(true);
    },
  });

  // A group session opens in the session detail once it is created. `discoverModalData` is declared just below: the callback
  // only runs after a successful create, long after both exist.
  const createSessionModalData = useCreateSessionModalData({
    onGroupSessionCreated: (session) => discoverModalData.onViewDetails(session.id),
  });
  // CLIENT-GROUP-SESSION-1: today's ongoing and scheduled sessions of the selected group, for the shortcut under the post composer.
  // CLIENT-GROUP-UI-1: the Chat tab shows it above the chat window too. Only read while one of those tabs shows (a member only: the
  // groups on this page are the caller's own).
  const groupSessionShortcut = useGroupSessionShortcutData(
    selectedGroup?.id,
    selectedGroup !== null && (activeGroupTab === 'posts' || activeGroupTab === 'chat'),
  );
  // CLIENT-GROUP-UI-1: the "Session" shortcut, shown under the post composer of the Posts tab and above the chat window of the Chat tab.
  const renderSessionShortcut = (group: { id: number; sportId: number; groupName: string }) => (
    <GroupSessionShortcut
      sessions={groupSessionShortcut.sessions}
      isNext={groupSessionShortcut.isNext}
      isLoading={groupSessionShortcut.isLoading}
      isError={groupSessionShortcut.isError}
      onRetry={groupSessionShortcut.retry}
      onCreate={() =>
        createSessionModalData.openCreateGroupSessionModal({
          id: group.id,
          sportId: group.sportId,
          name: group.groupName,
        })
      }
      onSeeAll={() => guardedSetActiveGroupTab('sessions')}
      sportsByKey={sportsByKey}
      currentUserId={user.id}
      onViewDetails={discoverModalData.onViewDetails}
      onParticipationAction={discoverModalData.onParticipationAction}
      isParticipationActionPending={discoverModalData.isParticipationActionPending}
    />
  );
  const activeSessionSportId = activeSport === 'all' ? undefined : sportIdForKey(activeSport);
  // CLIENT-SESSION-29 revision (2026-09-23) — see HomeFeedPage's identical comment.
  const firstOwnedSportId = data.sportProfiles[0]
    ? sportIdForKey(data.sportProfiles[0].key)
    : undefined;
  const discoverModalData = useDiscoverModalData(activeSessionSportId ?? firstOwnedSportId);

  // CLIENT-MODAL-1: both modals embed the zero-sport-profile gate, which renders
  // `addSportMutation.isError` — so their close has to clear it too, not just
  // AddSportModal's. Each hook's own close already resets the mutation it owns.
  const closeCreateSessionModal = () => {
    addSportMutation.reset();
    createSessionModalData.closeCreateModal();
  };
  const closeDiscoverModal = () => {
    addSportMutation.reset();
    discoverModalData.closeDiscoverModal();
  };
  // CLIENT-SESSION-9: separate instance from discoverModalData's own — this one backs the rail
  // card's action button, that one backs the Discover modal's result-grid cards.
  const railParticipationAction = useSessionParticipationAction();
  // Chat only (user decision, after Members/Settings/Posts all being forced
  // to the same viewport-derived height left short tabs with a large empty
  // gap below them — found live): the group box's height reaches the
  // browser's bottom edge, so the compose input never needs a page scroll to
  // reach, but only while the Chat tab is active. A hard `height`, not
  // `min-height` — GroupChatTabView already scrolls its own message list
  // internally (unlike Members/Posts), so there's no risk of clipping a
  // long conversation the way a min-height tab without that internal
  // scroll would just grow past the viewport instead.
  // CLIENT-MOBILE-SUPPORT-3: `100dvh` (the visible height: a phone's address bar and keyboard change it, `100vh` does not follow), and a
  // minimum so a very short screen (a phone in landscape) keeps a usable chat and scrolls the page instead (see the effect below).
  const groupChatBoxHeight =
    modalAnchorBottom !== null
      ? `max(calc(100dvh - ${modalAnchorBottom}px - 1.5rem), ${CHAT_BOX_MIN_HEIGHT_REM}rem)`
      : undefined;

  // The height above is measured via getBoundingClientRect(), which is
  // viewport-relative — if the page itself can still scroll, scrolling it
  // moves the anchor element up, shrinking `modalAnchorBottom` and growing
  // the computed chat height without bound (found live: "the chat content
  // keeps extending" while scrolling). Freezing page scroll while Chat is
  // active removes the only thing that could move the anchor, keeping the
  // height stable — the message list's own internal scroll (already
  // present) is what the user actually scrolls at that point.
  // CLIENT-MOBILE-SUPPORT-3: only while the frame fits the screen. On a screen too short for the minimum height the page keeps its own
  // scroll, otherwise the composer could not be reached at all.
  useEffect(() => {
    if (activeGroupTab !== 'chat' || selectedGroupId === null || modalAnchorBottom === null) return undefined;
    // Below `md` (a phone) the frame is sized by CSS alone, like the friend chat, and the page keeps its scroll: a frozen body kept the
    // scroll offset of the previous tab and let Safari drift the page when the keyboard opened.
    if (window.matchMedia?.('(min-width: 48rem)').matches === false) return undefined;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    if (window.innerHeight - modalAnchorBottom - 1.5 * rem < CHAT_BOX_MIN_HEIGHT_REM * rem) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [activeGroupTab, selectedGroupId, modalAnchorBottom]);

  return (
    <ModalAnchorProvider value={pillRowAnchorBottom}>
      <main className="md:py-4">
        <h1 className="sr-only">{t('page.title')}</h1>
        {/* CLIENT-MOBILE-SUPPORT-3: below `md` the pill row is hidden (the dropdown is in the header), so its wrapper takes no margin. */}
        <div className="md:mb-3">
          <SportSwitcher
            sports={data.sportProfiles}
            active={resolvedSport}
            onChange={guardedSetActiveSport}
            maxSports={sportCatalog.data.length || undefined}
            isCheckingCatalog={addSportLauncher.isCheckingCatalog}
            onAddSport={addSportLauncher.launch}
            isDisabled={!sportProfilesQuery.isReady}
            inactiveSports={inactiveSports}
            onInactiveSelect={inactiveSportPill.onInactiveSelect}
          />
        </div>
        {inactiveSportPill.nudge && <ReactivateSportNudgeDialog {...inactiveSportPill.nudge} />}
        <ReactivateSportNudgeDialog
          key={groupSportNudge ? `group-nudge-${groupSportNudge.groupId}` : 'closed'}
          isOpen={groupSportNudge !== null}
          mode="group"
          sportName={
            groupSportNudge !== null ? getSportProfileConfig(groupSportNudge.sportKey).label : ''
          }
          onLater={() => {
            if (groupSportNudge !== null) deferGroupNudge(groupSportNudge.groupId);
            setGroupSportNudge(null);
          }}
          onReactivate={() => {
            if (groupSportNudge === null) return;
            addSportMutation.mutate(
              { sportId: sportIdForKey(groupSportNudge.sportKey) ?? 0, isResume: true },
              { onSuccess: () => setGroupSportNudge(null) },
            );
          }}
          isReactivating={addSportMutation.isPending}
          isError={addSportMutation.isError}
          errorText={getCodedErrorMessage(addSportMutation.error)}
        />
        {/* CLIENT-GROUP-DISCOVERY-1: "Ask to join" a group of a sport whose profile is deactivated: reactivate it first, then the request goes out. */}
        <ReactivateSportNudgeDialog
          key={joinReactivate ? `join-nudge-${joinReactivate.sportKey}` : 'join-closed'}
          isOpen={joinReactivate !== null}
          mode="group"
          sportName={joinReactivate !== null ? getSportProfileConfig(joinReactivate.sportKey).label : ''}
          onLater={() => setJoinReactivate(null)}
          onReactivate={() => {
            if (joinReactivate === null) return;
            const { groupName, sportKey } = joinReactivate;
            addSportMutation.mutate(
              { sportId: sportIdForKey(sportKey) ?? 0, isResume: true },
              {
                onSuccess: () => {
                  sendJoinRequest(groupName);
                  setJoinReactivate(null);
                },
              },
            );
          }}
          isReactivating={addSportMutation.isPending}
          isError={addSportMutation.isError}
          errorText={getCodedErrorMessage(addSportMutation.error)}
        />
        {/* Every modal on this page positions below the group pill row specifically (user
          decision) — regardless of whether the cover banner is also showing underneath it.
          `modalAnchorRef` on the outer wrapper still measures through the banner too, for
          `groupChatBoxHeight` below (a separate, correct concern). */}
        <div ref={modalAnchorRef}>
          {/* flow-root: the pill row's -my-0.5 (room for its focus ring) must not collapse through <main> and pull it up. */}
          <div className="mb-1 flow-root md:mb-4" ref={pillRowAnchorRef}>
            <GroupSpaceSwitcher
              groups={data.groups}
              selectedGroupId={selectedGroupId}
              onSelect={guardedSelectGroupAndShowPosts}
              sportsByKey={sportsByKey}
              isLoading={isGroupsLoading}
              isError={isGroupsError}
              onRetry={retryGroups}
            />
          </div>
          {selectedGroup !== null && (
            <GroupCoverBanner
              group={selectedGroup}
              sport={selectedGroupSport}
              placeLabel={selectedGroupPlace}
              onBack={() => guardedSelectGroupAndShowPosts(null)}
            />
          )}
          {isSelectionPending && (
            <GroupCoverBannerPlaceholder
              sport={pendingSelectionSport}
              onBack={() => guardedSelectGroupAndShowPosts(null)}
            />
          )}
        </div>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[2.1fr_0.9fr]">
          <div className="min-w-0">
            {isSelectionPending ? null : selectedGroup === null ? (
              <GroupDiscoveryPanel
                groups={data.groups}
                sportsByKey={sportsByKey}
                onOpenGroup={guardedSelectGroupAndShowPosts}
                onCreateGroup={openCreateGroup}
                onJoinGroup={openJoinGroupWithQuery}
                isLoading={isGroupsLoading}
                isError={isGroupsError}
                onRetry={retryGroups}
                invitations={groupInvitationsData.invitations}
                isInvitationsLoading={groupInvitationsData.isLoading}
                isInvitationsError={groupInvitationsData.isError}
                onRetryInvitations={groupInvitationsData.retry}
                onAcceptInvitation={handleAcceptInvitation}
                onRejectInvitation={setRejectingInvitationId}
                isAcceptingInvitation={groupInvitationsData.isAccepting}
                isRejectingInvitation={groupInvitationsData.isRejecting}
                joinRequests={joinRequestsQuery.data?.content ?? []}
                isJoinRequestsLoading={joinRequestsQuery.isLoading}
                isJoinRequestsError={joinRequestsQuery.isError}
                onRetryJoinRequests={() => joinRequestsQuery.refetch()}
                onWithdrawJoinRequest={(requestId) =>
                  cancelJoinRequestMutation.mutate(requestId, { onError: showActionError })
                }
                isWithdrawingJoinRequest={cancelJoinRequestMutation.isPending}
                suggestions={{
                  groups: suggestedGroupsData.groups,
                  isLoading: suggestedGroupsData.isLoading,
                  isError: suggestedGroupsData.isError,
                  onRetry: suggestedGroupsData.retry,
                  hasMore: suggestedGroupsData.hasMore,
                  onLoadMore: suggestedGroupsData.loadMore,
                  isLoadingMore: suggestedGroupsData.isLoadingMore,
                  isLoadMoreError: suggestedGroupsData.isLoadMoreError,
                  requestingGroupName: askToJoinMutation.isPending ? (askToJoinMutation.variables?.groupName ?? null) : null,
                  onAskToJoin: (group) => {
                    if (!gateAskToJoin(group)) sendJoinRequest(group.groupName);
                  },
                }}
              />
            ) : (
              <div
                className={cn(
                  'border-hairline flex flex-col gap-3 rounded-xl border-border bg-surface-2 p-3.5 sm:flex-row sm:gap-3.5',
                  // Phone: the chat is a full-screen sheet (PhoneChatSheet), so the card needs no height of its own there.
                  activeGroupTab === 'chat' && 'md:h-(--group-chat-box-height)',
                )}
                style={
                  activeGroupTab === 'chat' && groupChatBoxHeight !== undefined
                    ? ({ '--group-chat-box-height': groupChatBoxHeight } as CSSProperties)
                    : undefined
                }
              >
                <GroupTabs
                  activeTab={activeGroupTab}
                  showFund={showFundTab}
                  onChange={(tab) => {
                    setStatsStart(null);
                    guardedSetActiveGroupTab(tab);
                  }}
                />
                <div className="min-h-0 min-w-0 flex-1">
                  {activeGroupTab === 'posts' && (
                    <div className="flex flex-col gap-3.5">
                      <CreatePostForm
                        currentUser={{
                          firstName: user.firstName,
                          fullName: displayNameOf(user),
                          avatarUrl: user.avatarUrl,
                        }}
                        onSubmit={handleSubmitPost}
                        isSubmitting={isCreatingPost}
                        isError={isCreatePostError}
                        errorText={getCodedErrorMessage(createPostError)}
                        onLocationClick={noop}
                        onTagSportClick={noop}
                        canBroadcast={canBroadcast}
                        showSportAndLocation={false}
                        mentionSource={composerMentionSource}
                      />
                      {renderSessionShortcut(selectedGroup)}
                      <Feed
                        posts={data.posts}
                        activeSport={activeSport}
                        sportsByKey={sportsByKey}
                        currentUserId={currentUserId}
                        onToggleLike={toggleLike}
                        onHashtagClick={(tag) => {
                          setActiveHashtag(tag);
                          setIsHashtagModalOpen(true);
                        }}
                        onDeletePost={deletePost}
                        onOpenComments={setActiveCommentsPostId}
                        hasMorePosts={hasMorePosts}
                        isFetchingMorePosts={isFetchingMorePosts}
                        onLoadMore={fetchMorePosts}
                        isLoading={isLoading}
                        isError={isError}
                        showSportBadge={activeSport === 'all'}
                        showGroupName={false}
                        onRetry={retryPosts}
                        isLoadMoreError={isLoadMorePostsError}
                      />
                    </div>
                  )}
                  {activeGroupTab === 'sessions' && (
                    <GroupSessionsTab
                      key={selectedGroup.id}
                      groupId={selectedGroup.id}
                      groupCreatedAt={selectedGroup.createdAt}
                      onCreate={() =>
                        createSessionModalData.openCreateGroupSessionModal({
                          id: selectedGroup.id,
                          sportId: selectedGroup.sportId,
                          name: selectedGroup.groupName,
                        })
                      }
                      sportsByKey={sportsByKey}
                      currentUserId={user.id}
                      onViewDetails={discoverModalData.onViewDetails}
                      onParticipationAction={discoverModalData.onParticipationAction}
                      isParticipationActionPending={discoverModalData.isParticipationActionPending}
                    />
                  )}
                  {activeGroupTab === 'statistics' && (
                    <GroupStatisticsTab
                      key={`${selectedGroup.id}-${statsStart?.nonce ?? 0}`}
                      initialSegment={statsStart === null ? undefined : 'leaderboard'}
                      groupId={selectedGroup.id}
                      currentUserRole={selectedGroup.currentUserRole}
                      sportId={selectedGroup.sportId}
                      onOpenSettings={() => guardedSetActiveGroupTab('settings')}
                      onChangeRanking={(kind) => {
                        requestStatsFocus(kind === 'PARTNER' ? 'rankingPair' : 'rankingSingle');
                        guardedSetActiveGroupTab('settings');
                      }}
                    />
                  )}
                  {activeGroupTab === 'fund' && (
                    <GroupFundTab
                      groupId={selectedGroup.id}
                      members={fundSetting.members}
                      isMembersLoading={fundSetting.isMembersLoading}
                      currentUserId={currentUserId ?? null}
                      fund={fundSetting.fund}
                      isLoading={fundSetting.isLoading}
                      isError={fundSetting.isError}
                      onRetry={fundSetting.onRetry}
                      currentUserRole={selectedGroup.currentUserRole}
                      onOpenSettings={() => {
                        requestFundFocus();
                        guardedSetActiveGroupTab('settings');
                      }}
                    />
                  )}
                  {activeGroupTab === 'chat' && !isDesktop && (
                    <PhoneChatSheet
                      title={selectedGroup.groupName}
                      onClose={() => setActiveGroupTab('posts')}
                    >
                      <GroupChatTab key={selectedGroup.id} groupId={selectedGroup.id} currentUserId={user.id} className="min-h-0" />
                    </PhoneChatSheet>
                  )}
                  {activeGroupTab === 'chat' && isDesktop && (
                    // CLIENT-GROUP-UI-1: the session shortcut sits right above the chat window, inside the box's computed height: only
                    // the message list gives up room for it (the window keeps its own scroll and the composer stays in view).
                    <div className="flex h-full flex-col gap-3.5">
                      {/* CLIENT-MOBILE-SUPPORT-3: below `md` the chat takes the whole frame, so the shortcut is not drawn here. */}
                      <div className="max-md:hidden">{renderSessionShortcut(selectedGroup)}</div>
                      <div className="min-h-0 flex-1">
                        <GroupChatTab
                          key={selectedGroup.id}
                          groupId={selectedGroup.id}
                          currentUserId={user.id}
                          className="min-h-40"
                        />
                      </div>
                    </div>
                  )}
                  {activeGroupTab === 'members' && (
                    <GroupMembersTab
                      canManage={membersTabData.canManage}
                      currentUserId={currentUserId}
                      approvalQueue={membersTabData.approvalQueue}
                      isApprovalQueueLoading={membersTabData.isApprovalQueueLoading}
                      isApprovalQueueError={membersTabData.isApprovalQueueError}
                      onRetryApprovalQueue={membersTabData.retryApprovalQueue}
                      onAcceptItem={membersTabData.acceptApprovalQueueItem}
                      onDeclineItem={(item) => {
                        // A join request asks for an optional reason first (CLIENT-GROUP-NOTIF-2); an invitation waiting for approval has no reason on the server, so it declines at once.
                        if (item.type === 'join_request') setDecliningJoinRequest(item.data);
                        else membersTabData.declineApprovalQueueItem(item);
                      }}
                      isAcceptingItem={membersTabData.isAcceptingApprovalQueueItem}
                      isDecliningItem={membersTabData.isDecliningApprovalQueueItem}
                      sentInvitations={membersTabData.sentInvitations}
                      isSentInvitationsLoading={membersTabData.isSentInvitationsLoading}
                      isSentInvitationsError={membersTabData.isSentInvitationsError}
                      onRetrySentInvitations={membersTabData.retrySentInvitations}
                      onCancelInvitation={membersTabData.cancelInvitation}
                      isCancelingInvitation={membersTabData.isCancelingInvitation}
                      administrators={membersTabData.administrators}
                      members={membersTabData.members}
                      isMembersLoading={membersTabData.isMembersLoading}
                      isMembersError={membersTabData.isMembersError}
                      onRetryMembers={membersTabData.retryMembers}
                      onInviteFriend={openInviteFriend}
                    />
                  )}
                  {activeGroupTab === 'settings' && (
                    <GroupSettingsTab
                      group={selectedGroup}
                      currentUserRole={selectedGroup.currentUserRole}
                      onUpdatePrivacy={handleUpdatePrivacy}
                      isUpdatingPrivacy={updateGroupMutation.isPending}
                      isUpdatePrivacyError={updateGroupMutation.isError}
                      privacyErrorText={getCodedErrorMessage(updateGroupMutation.error)}
                      onSaveGeo={handleSaveGeo}
                      isSavingGeo={updateGroupGeoMutation.isPending}
                      isSaveGeoError={updateGroupGeoMutation.isError}
                      saveGeoErrorText={getCodedErrorMessage(updateGroupGeoMutation.error)}
                      onLeave={handleLeaveGroup}
                      isLeaving={leaveGroupMutation.isPending}
                      isLeaveError={leaveGroupMutation.isError}
                      leaveErrorText={getCodedErrorMessage(leaveGroupMutation.error)}
                      onRequestDelete={() => setIsDeleteConfirmOpen(true)}
                      groupSettings={settingsGuard.settings}
                      isSettingsLoading={settingsGuard.isSettingsLoading}
                      isSettingsError={settingsGuard.isSettingsError}
                      onUpdateSetting={settingsGuard.updateSettingField}
                      groupInfo={settingsGuard.info}
                      isGroupInfoLoading={settingsGuard.isInfoLoading}
                      isGroupInfoError={settingsGuard.isInfoError}
                      onUpdateGroupInfoField={settingsGuard.updateInfoField}
                      onCommitGroupInfoField={settingsGuard.commitInfoField}
                      groupInfoFieldError={settingsGuard.infoFieldError}
                      hasUnsavedPermissionChanges={settingsGuard.hasSettingsChanges}
                      onSavePermission={settingsGuard.saveSettings}
                      onUndoPermission={settingsGuard.undoSettings}
                      changedPermissionFields={settingsGuard.changedSettings}
                      isSavingPermission={settingsGuard.isSavingSettings}
                      isSavePermissionError={settingsGuard.isSettingsSaveError}
                      savePermissionErrorText={getCodedErrorMessage(
                        settingsGuard.settingsSaveError,
                      )}
                      sessionsConfig={sessionsConfig}
                      statisticsSetting={statisticsSetting}
                      statsReset={statsReset}
                      statsFocusPart={statsFocusPart}
                      onStatsFocusHandled={clearStatsFocus}
                      fundSetting={fundSetting}
                      currentUserId={currentUserId ?? null}
                      fundFocus={fundFocus}
                      onFundFocusHandled={clearFundFocus}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
          {/* CLIENT-MOBILE-SUPPORT-3: below `md` the Chat tab's frame fills the screen, so the rail (under it in one column) is not drawn. */}
          <div className={cn('flex min-w-0 flex-col gap-3.5', activeGroupTab === 'chat' && selectedGroup !== null && 'max-md:hidden')}>
            <UpcomingMatches
              matches={data.upcomingMatches}
              activeSport={activeSport}
              sportsByKey={sportsByKey}
              currentUserId={discoverModalData.currentUserId ?? ''}
              onSeeAll={() => navigate('/matches')}
              onViewDetails={discoverModalData.onViewDetails}
              onCreateMatch={createSessionModalData.openCreateModal}
              onJoinMatch={discoverModalData.openDiscoverModal}
              isSportsReady={sportProfilesQuery.isReady}
              onParticipationAction={railParticipationAction.onParticipationAction}
              isParticipationActionPending={railParticipationAction.isParticipationActionPending}
            />
            <RailLeaderboard
              groupId={selectedGroup?.id}
              groupName={selectedGroup?.groupName}
              // inside a group the board kind is the group's own sport's (`record.leaderboard`), else the page's sport
              sportId={selectedGroup?.sportId ?? (activeSport === 'all' ? undefined : sportIdForKey(activeSport))}
              onOpenGroupBoard={openGroupLeaderboard}
            />
          </div>
        </div>
        <CommentSection
          isOpen={activeCommentsPostId !== null && !hideComments}
          onClose={() => setActiveCommentsPostId(null)}
          currentUserId={currentUserId}
          currentUser={{
            fullName: displayNameOf(user),
            avatarUrl: user.avatarUrl,
          }}
          mentionSource={commentMentionSource}
          post={activeCommentsPost}
          sport={activeCommentsPostSport}
          isPostLoading={activeCommentsPostQuery.isLoading}
          isPostError={activeCommentsPostQuery.isError}
          comments={commentsData.data}
          isLoading={commentsData.isLoading}
          isError={commentsData.isError}
          hasMore={commentsData.hasMore}
          isFetchingMore={commentsData.isFetchingMore}
          onFetchMore={commentsData.fetchMore}
          onAddComment={commentsData.addComment}
          onAddReply={commentsData.addReply}
          isPosting={commentsData.isPosting}
          onDeleteComment={commentsData.deleteComment}
          onToggleCommentLike={commentsData.toggleCommentLike}
          onTogglePostLike={() => {
            // FEED-12: takes the already-resolved post directly — see
            // HomeFeedPage's own equivalent comment for the full reasoning.
            if (activeCommentsPost !== null) toggleLikeForPost(activeCommentsPost);
          }}
          onHashtagClick={(tag) => {
            // Symmetric with HashtagPostsModal's own "close first" behavior —
            // close the comment dialog before opening the hashtag modal,
            // rather than stacking two dialogs.
            setActiveCommentsPostId(null);
            setActiveHashtag(tag);
            setIsHashtagModalOpen(true);
          }}
        />
        <CreateGroupModal
          key={`create-group-${createGroupOpenCount}`}
          isOpen={isCreateGroupOpen}
          onClose={() => {
            createGroupMutation.reset();
            setIsCreateGroupOpen(false);
          }}
          sportsByKey={sportsByKey}
          initialSport={lockedSport}
          initialGeo={{ countryId: myProfile.data?.countryId ?? null, regionId: myProfile.data?.regionId ?? null }}
          initialGroupName={pendingCreateGroupName}
          isSubmitting={createGroupMutation.isPending}
          isError={createGroupMutation.isError}
          errorText={getCodedErrorMessage(createGroupMutation.error)}
          onSubmit={(payload, pictures) =>
            createGroupMutation.mutate(payload, {
              onSuccess: (group) => {
                selectGroupAndShowPosts(group.id, group.sportId);
                setIsCreateGroupOpen(false);
                // CLIENT-MEDIA-2: the group exists now; its pictures are applied after, a failure never undoes it.
                void applyGroupPictures(group.id, pictures);
              },
            })
          }
        />
        <JoinGroupModal
          isOpen={isJoinGroupOpen}
          onClose={() => setIsJoinGroupOpen(false)}
          inputValue={joinGroupModalData.inputValue}
          onInputChange={joinGroupModalData.setInputValue}
          onSearch={joinGroupModalData.submitSearch}
          sport={joinGroupModalData.sport}
          onSportChange={joinGroupModalData.setSport}
          sportOptions={sportOptions}
          place={joinGroupModalData.place}
          onPlaceChange={joinGroupModalData.setPlace}
          suggestions={joinGroupModalData.suggestions}
          sportsByKey={sportsByKey}
          isRequestError={joinGroupModalData.isRequestError}
        />
        <InviteFriendModal
          isOpen={isInviteFriendOpen}
          onClose={() => setIsInviteFriendOpen(false)}
          inputValue={inviteFriendModalData.inputValue}
          onInputChange={inviteFriendModalData.setInputValue}
          rows={inviteFriendModalData.rows}
          isSearching={inviteFriendModalData.isSearching}
          isSearchError={inviteFriendModalData.isSearchError}
          onInvite={inviteFriendModalData.sendInvite}
        />
        <NoSportsToAddDialog
          isOpen={addSportLauncher.isDialogOpen}
          onClose={addSportLauncher.closeDialog}
          isCatalogUnavailable={addSportLauncher.isCatalogUnavailable}
          onRetry={addSportLauncher.retry}
          isRetrying={addSportLauncher.isCheckingCatalog}
        />
        <AddSportModal
          key={`add-sport-${addSportOpenCount}`}
          isOpen={isAddSportOpen}
          onClose={() => {
            addSportMutation.reset();
            setIsAddSportOpen(false);
          }}
          availableSports={availableSports}
          resumableProfiles={resumableProfiles}
          isSubmitting={addSportMutation.isPending}
          isError={addSportMutation.isError}
          errorText={getCodedErrorMessage(addSportMutation.error)}
          onSubmit={(payload) =>
            addSportMutation.mutate(payload, { onSuccess: () => setIsAddSportOpen(false) })
          }
          promptMessage={addSportPromptMessage}
        />
        <DeclineJoinRequestDialog
          key={decliningJoinRequest?.id ?? 'none'}
          isOpen={decliningJoinRequest !== null}
          onClose={() => setDecliningJoinRequest(null)}
          onConfirm={(reason) => {
            if (decliningJoinRequest === null) return;
            membersTabData.declineApprovalQueueItem({ type: 'join_request', data: decliningJoinRequest }, reason);
            setDecliningJoinRequest(null);
          }}
          isSubmitting={membersTabData.isDecliningApprovalQueueItem}
          requesterName={decliningJoinRequest?.userFullName ?? ''}
        />
        <RejectInvitationConfirmDialog
          key={rejectingInvitationId ?? 'none'}
          isOpen={rejectingInvitationId !== null}
          onClose={() => {
            groupInvitationsData.resetReject();
            setRejectingInvitationId(null);
          }}
          onConfirm={(reason) => {
            if (rejectingInvitationId === null) return;
            groupInvitationsData.rejectInvitation(rejectingInvitationId, reason);
            setRejectingInvitationId(null);
          }}
          isSubmitting={groupInvitationsData.isRejecting}
          isError={groupInvitationsData.isRejectError}
          groupName={
            groupInvitationsData.invitations.find((inv) => inv.id === rejectingInvitationId)
              ?.groupName ?? ''
          }
        />
        {/* GRP-8 part 5: two-step gate before accepting an invitation for a
          sport the invitee has no profile for — the plain-copy intro first
          (OK button, decoupled from the form per user decision), then the
          existing AddSportModal pre-selected to just that one sport. */}
        <AddSportIntroDialog
          isOpen={sportGate?.step === 'intro'}
          onClose={() => setSportGate(null)}
          onConfirm={() =>
            setSportGate((current) => (current !== null ? { ...current, step: 'form' } : null))
          }
          sportName={sportGate !== null ? getSportProfileConfig(sportGate.sportKey).label : ''}
          purpose={sportGate?.then.kind === 'join' ? 'join' : 'invitation'}
        />
        <AddSportModal
          key={sportGate !== null ? `sport-gate-${sportGate.then.kind}-${sportGate.sportKey}` : 'sport-gate-none'}
          isOpen={sportGate?.step === 'form'}
          onClose={() => {
            addSportMutation.reset();
            setSportGate(null);
          }}
          availableSports={sportGate !== null ? [sportGate.sportKey] : []}
          resumableProfiles={resumableProfiles}
          isSubmitting={addSportMutation.isPending}
          isError={addSportMutation.isError}
          errorText={getCodedErrorMessage(addSportMutation.error)}
          onSubmit={(payload) =>
            addSportMutation.mutate(payload, {
              onSuccess: () => {
                if (sportGate?.then.kind === 'accept') groupInvitationsData.acceptInvitation(sportGate.then.invitationId);
                if (sportGate?.then.kind === 'join') sendJoinRequest(sportGate.then.groupName);
                setSportGate(null);
              },
            })
          }
        />
        <HashtagPostsModal
          isOpen={isHashtagModalOpen}
          onClose={() => {
            setIsHashtagModalOpen(false);
            setActiveHashtag(null);
          }}
          tag={activeHashtag}
          posts={hashtagResultsData.data.posts}
          sportsByKey={sportsByKey}
          currentUserId={hashtagResultsData.currentUserId}
          onToggleLike={hashtagResultsData.toggleLike}
          onHashtagClick={(tag) => setActiveHashtag(tag)}
          onDeletePost={hashtagResultsData.deletePost}
          onOpenComments={(postId) => {
            // Hide the modal but keep `activeHashtag` set — see the state
            // declaration's comment for why clearing it here would break
            // usePost's own cache-seeding above.
            setIsHashtagModalOpen(false);
            setActiveCommentsPostId(postId);
          }}
          hasMorePosts={hashtagResultsData.hasMorePosts}
          isFetchingMorePosts={hashtagResultsData.isFetchingMorePosts}
          onLoadMore={hashtagResultsData.fetchMorePosts}
          isLoading={hashtagResultsData.isLoading}
          isError={hashtagResultsData.isError}
          onRetry={hashtagResultsData.retryPosts}
          isLoadMoreError={hashtagResultsData.isLoadMorePostsError}
        />
        <UpdateBroadcastConfirmDialog
          isOpen={pendingBroadcastContent !== null}
          onClose={() => {
            resetBroadcastUpdate();
            setPendingBroadcastContent(null);
          }}
          onConfirm={confirmUpdateBroadcast}
          isSubmitting={isUpdatingBroadcast}
          isError={isBroadcastUpdateError}
          errorText={getCodedErrorMessage(broadcastUpdateError)}
          existingText={activeBroadcastForSelectedGroup?.content ?? ''}
        />
        {selectedGroup !== null && (
          <DeleteGroupConfirmDialog
            isOpen={isDeleteConfirmOpen}
            onClose={() => {
              deleteGroupMutation.reset();
              setIsDeleteConfirmOpen(false);
            }}
            onConfirm={handleConfirmDeleteGroup}
            isSubmitting={deleteGroupMutation.isPending}
            isError={deleteGroupMutation.isError}
            errorText={getCodedErrorMessage(deleteGroupMutation.error)}
            groupName={selectedGroup.groupName}
          />
        )}
        <GroupActionErrorDialog
          message={actionError !== null ? getErrorMessage(actionError.error) : null}
          onDismiss={() => setActionError(null)}
        />
        <SettingsUnsavedChangesDialog
          isOpen={settingsGuard.isLeaveDialogOpen}
          onCancel={settingsGuard.cancelLeave}
          onDiscard={settingsGuard.discard}
          onCheck={checkUnsavedChanges}
          subject={seasonOnlyUnsaved ? 'season' : 'settings'}
        />
        <CreateSessionModal
          key={createSessionModalData.isCreateModalOpen ? 'open' : 'closed'}
          isOpen={createSessionModalData.isCreateModalOpen}
          onClose={closeCreateSessionModal}
          sportsByKey={sportsByKey}
          group={createSessionModalData.createGroup ?? undefined}
          audienceSearch={createSessionModalData.audienceSearch}
          activeSport={activeSport}
          selectedLocation={createSessionModalData.selectedLocationForCreate}
          onOpenLocationPicker={createSessionModalData.onOpenLocationPickerForCreate}
          locationPicker={createSessionModalData.locationPickerForCreate}
          friends={createSessionModalData.friends}
          isFriendsLoading={createSessionModalData.isFriendsLoading}
          onEffectiveSportChange={createSessionModalData.onEffectiveSportChangeForCreate}
          favoriteLocations={createSessionModalData.favoriteLocationsForCreate}
          isFavoriteLocationsLoading={createSessionModalData.isFavoriteLocationsLoading}
          onSelectLocation={createSessionModalData.onSelectLocationForCreate}
          onSubmit={createSessionModalData.submitCreate}
          isSubmitting={createSessionModalData.isCreating}
          isError={createSessionModalData.isCreateError}
          errorText={createSessionModalData.createErrorText}
          sessionAttributeSchema={createSessionModalData.sessionAttributeSchema}
          sessionAttributeValues={createSessionModalData.sessionAttributeValues}
          onSessionAttributeChange={createSessionModalData.onSessionAttributeChange}
          refChoiceSource={createSessionModalData.refChoiceSource}
          refDraftOptions={createSessionModalData.refDraftOptions}
          onAddRefDraftOption={createSessionModalData.onAddRefDraftOption}
          refBaseSchema={createSessionModalData.refBaseSchema}
          availableSports={availableSports}
          resumableProfiles={resumableProfiles}
          onAddSport={addSportMutation.mutate}
          isAddingSport={addSportMutation.isPending}
          isAddSportError={addSportMutation.isError}
        />
        <SessionDiscoverModal
          isOpen={discoverModalData.isDiscoverModalOpen}
          onClose={closeDiscoverModal}
          sportId={discoverModalData.sportId}
          onSportIdChange={discoverModalData.onSportIdChange}
          searchText={discoverModalData.searchText}
          onSearchTextChange={discoverModalData.setSearchText}
          isLocationFilterAvailable={discoverModalData.isLocationFilterAvailable}
          selectedLocations={discoverModalData.selectedLocations}
          onToggleLocation={discoverModalData.toggleLocation}
          onClearLocationFilter={discoverModalData.clearLocationFilter}
          favoriteLocations={discoverModalData.favoriteLocations}
          isFavoriteLocationsLoading={discoverModalData.isFavoriteLocationsLoading}
          locationSearchText={discoverModalData.locationSearchText}
          onLocationSearchTextChange={discoverModalData.setLocationSearchText}
          locationSearchResults={discoverModalData.locationSearchResults}
          isLocationSearchLoading={discoverModalData.isLocationSearchLoading}
          onOpenLocationPicker={discoverModalData.onOpenLocationPicker}
          locationPicker={discoverModalData.locationPicker}
          selectedStatuses={discoverModalData.selectedStatuses}
          onToggleStatus={discoverModalData.toggleStatus}
          minOpenSlotsText={discoverModalData.minOpenSlotsText}
          onMinOpenSlotsTextChange={discoverModalData.setMinOpenSlotsText}
          onClearOpenSlotsFilter={discoverModalData.clearOpenSlotsFilter}
          feeType={discoverModalData.feeType}
          onToggleFeeType={discoverModalData.toggleFeeType}
          maxFeeAmountVndText={discoverModalData.maxFeeAmountVndText}
          onMaxFeeAmountVndChange={discoverModalData.setMaxFeeAmountVndText}
          onClearFeeFilter={discoverModalData.clearFeeFilter}
          startTimeFilter={discoverModalData.startTimeFilter}
          onStartTimeFilterChange={discoverModalData.setStartTimeFilter}
          startTime={discoverModalData.startTime}
          onStartTimeChange={discoverModalData.setStartTime}
          onClearTimeFilter={discoverModalData.clearTimeFilter}
          sessions={discoverModalData.sessions}
          isLoading={discoverModalData.isLoading}
          isError={discoverModalData.isError}
          hasMore={discoverModalData.hasMore}
          isFetchingMore={discoverModalData.isFetchingMore}
          onLoadMore={discoverModalData.onLoadMore}
          sportsByKey={sportsByKey}
          currentUserId={discoverModalData.currentUserId ?? ''}
          onViewDetails={discoverModalData.onViewDetails}
          onParticipationAction={discoverModalData.onParticipationAction}
          isParticipationActionPending={discoverModalData.isParticipationActionPending}
          availableSports={availableSports}
          resumableProfiles={resumableProfiles}
          onAddSport={addSportMutation.mutate}
          isAddingSport={addSportMutation.isPending}
          isAddSportError={addSportMutation.isError}
        />
        <SessionDetailModal
          isOpen={discoverModalData.selectedSessionId !== null}
          onClose={discoverModalData.closeDetail}
          session={discoverModalData.selectedSession}
          sportsByKey={sportsByKey}
          sessionAttributeSchema={discoverModalData.sessionAttributeSchema}
          refBaseSchema={discoverModalData.refBaseSchema}
          isLoading={discoverModalData.isSessionLoading}
          isError={discoverModalData.isSessionError}
          loadError={discoverModalData.sessionLoadError}
          participants={discoverModalData.participants}
          isParticipantsLoading={discoverModalData.isParticipantsLoading}
          isParticipantsError={discoverModalData.isParticipantsError}
          result={discoverModalData.result}
          recordCommands={discoverModalData.recordCommands}
          seasonArea={discoverModalData.seasonArea}
          share={discoverModalData.share}
          mentionSource={discoverModalData.mentionSource}
          currentUserId={discoverModalData.currentUserId}
          canManage={discoverModalData.canManage}
          selectedCompletionLocation={discoverModalData.selectedCompletionLocation}
          onOpenCompletionLocationPicker={discoverModalData.onOpenCompletionLocationPicker}
          completionLocationPicker={discoverModalData.completionLocationPicker}
          completionFavorites={discoverModalData.completionFavorites}
          onClearCompletionLocation={discoverModalData.onClearCompletionLocation}
          refChoiceSource={discoverModalData.detailRefChoiceSource}
          onUpdateSession={discoverModalData.onUpdateSession}
          isUpdatingSession={discoverModalData.isUpdatingSession}
          isUpdateSessionError={discoverModalData.isUpdateSessionError}
          updateSessionErrorText={discoverModalData.updateSessionErrorText}
          isScheduleConfirmOpen={discoverModalData.isScheduleConfirmOpen}
          onScheduleConfirmOpenChange={discoverModalData.onScheduleConfirmOpenChange}
          onSchedule={discoverModalData.onSchedule}
          isScheduling={discoverModalData.isScheduling}
          isScheduleError={discoverModalData.isScheduleError}
          scheduleErrorText={discoverModalData.scheduleErrorText}
          onJoin={discoverModalData.onJoin}
          isJoining={discoverModalData.isJoining}
          isJoinError={discoverModalData.isJoinError}
          onLeave={discoverModalData.onLeave}
          isLeaving={discoverModalData.isLeaving}
          isLeaveError={discoverModalData.isLeaveError}
          onConfirmCancel={discoverModalData.onConfirmCancel}
          isCancelling={discoverModalData.isCancelling}
          isCancelError={discoverModalData.isCancelError}
          cancelErrorText={discoverModalData.cancelErrorText}
          requestedParticipants={discoverModalData.requestedParticipants}
          isRequestedParticipantsLoading={discoverModalData.isRequestedParticipantsLoading}
          isRequestedParticipantsError={discoverModalData.isRequestedParticipantsError}
          onApproveParticipant={discoverModalData.onApproveParticipant}
          isApprovingParticipant={discoverModalData.isApprovingParticipant}
          onRejectParticipant={discoverModalData.onRejectParticipant}
          isRejectingParticipant={discoverModalData.isRejectingParticipant}
          onToggleLike={discoverModalData.onToggleLike}
          isTogglingLike={discoverModalData.isTogglingLike}
          currentUser={{
            fullName: displayNameOf(user),
            avatarUrl: user.avatarUrl,
          }}
          comments={discoverModalData.comments}
          isCommentsLoading={discoverModalData.isCommentsLoading}
          isCommentsError={discoverModalData.isCommentsError}
          isCommentsForbidden={discoverModalData.isCommentsForbidden}
          hasMoreComments={discoverModalData.hasMoreComments}
          isFetchingMoreComments={discoverModalData.isFetchingMoreComments}
          onFetchMoreComments={discoverModalData.onFetchMoreComments}
          onAddComment={discoverModalData.onAddComment}
          onAddCommentReply={discoverModalData.onAddCommentReply}
          isPostingComment={discoverModalData.isPostingComment}
          onDeleteComment={discoverModalData.onDeleteComment}
          onToggleCommentLike={discoverModalData.onToggleCommentLike}
        />
      </main>
    </ModalAnchorProvider>
  );
}
