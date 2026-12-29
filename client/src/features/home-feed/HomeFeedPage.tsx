import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { useHomeFeedStore } from '@/app/homeFeedStore';
import { usePost } from '@/features/feed/hooks/usePost';
import { usePostErrorGuard } from '@/features/feed/postErrors';
import { sportIdForKey, sportKeyForId } from '@/features/feed/sportIdMap';
import { usePostMentionSource } from '@/features/feed/hooks/usePostMentionSource';
import { useCommentsData } from '@/features/feed/useCommentsData';
import { useHashtagResultsData } from '@/features/feed/useHashtagResultsData';
import { CreateSessionModal } from '@/features/session/components/CreateSessionModal';
import { SessionDetailModal } from '@/features/session/components/SessionDetailModal';
import { SessionDiscoverModal } from '@/features/session/components/SessionDiscoverModal';
import { useSessionParticipationAction } from '@/features/session/hooks/useSessionParticipationAction';
import { useCreateSessionModalData } from '@/features/session/useCreateSessionModalData';
import { useDiscoverModalData } from '@/features/session/useDiscoverModalData';
import { AddSportModal } from '@/shared/components/AddSportModal';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { NoSportsToAddDialog } from '@/shared/components/NoSportsToAddDialog';
import { CommentSection } from '@/shared/components/CommentSection';
import { CreatePostForm } from '@/shared/components/CreatePostForm';
import { Feed } from '@/shared/components/Feed';
import { HashtagPostsModal } from '@/shared/components/HashtagPostsModal';
import { RailLeaderboard } from '@/features/leaderboard/components/RailLeaderboard';
import { SportSwitcher } from '@/shared/components/SportSwitcher';
import { UpcomingMatches } from '@/shared/components/UpcomingMatches';
import { useAddSportProfile } from '@/shared/hooks/useAddSportProfile';
import { useAddSportLauncher } from '@/shared/hooks/useAddSportLauncher';
import { useResumableSports } from '@/shared/hooks/useResumableSports';
import { useResolvedActiveSport } from '@/shared/hooks/useResolvedActiveSport';
import { useInactiveSportPillSelect } from '@/shared/hooks/useInactiveSportPillSelect';
import { ReactivateSportNudgeDialog } from '@/shared/components/ReactivateSportNudgeDialog';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useAnchorBottom, ModalAnchorProvider } from '@/shared/lib/modalAnchor';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { useHomeCommunity } from './useHomeCommunity';
import { usePostComposerTarget } from '@/shared/hooks/usePostComposerTarget';
import { useHomeFeedData } from './useHomeFeedData';
import { displayNameOf } from '@/shared/lib/displayName';

// Callback-only entry points in this epic — the destinations (Matches screen,
// broadcast detail) are future tickets. "Add sport" is real (SPORT-1);
// hashtag click-through is real now too (FEED-6, via HashtagPostsModal).
const noop = () => {};

/**
 * Assembles the Home Feed (HF-7): SportSwitcher above a two-column grid —
 * feed left, rail (Upcoming → Leaderboard) right, stacking below md
 * (768px; HF-8 hardens responsiveness). TopBar/NavTabs come from AppShell, not
 * here. activeSport lives in its own `homeFeedStore` — independent of the
 * Groups page's `groupsPageStore` (2026-07-25 decision, reversing FEED-4's
 * original single shared store: switching sport on one page used to be able
 * to silently affect the other, since both read/wrote the same field).
 *
 * Feed's posts are real (FEED-1, `usePersonalFeed()` behind
 * `useHomeFeedData()`); sportProfiles (SPORT-1) and hashtags (FEED-6) are
 * real too — upcomingMatches/broadcasts stay mock until FEED-7 lands (matches
 * stay mock for the whole MVP, no backend module exists). isLoading/isError
 * now come from the real feed query; Feed itself renders nothing for either
 * today (FEED-8 owns the actual loading/error UI). Home Feed always shows the
 * personal feed — group-feed switching lives entirely on the Groups page
 * (FEED-4); selectedGroupId is irrelevant here.
 *
 * Hashtag click-through (FEED-6) opens `HashtagPostsModal` via page-local
 * `activeHashtag` state — clicking a post's comment icon while that modal is
 * open closes it first and opens `CommentSection` instead (user decision:
 * simpler than stacking two dialogs).
 *
 * FEED-12: the comment dialog's open state now lives in the URL
 * (`/posts/:postId`, matched here via `useParams`), not page-local state —
 * this is what makes a shared link work (App.tsx routes `/posts/:postId` to
 * this same page) and gives Back/Forward the dialog's open/close for free.
 * Opening pushes a history entry (`navigate(`/posts/${id}`)`); closing
 * always lands deterministically on `/` (`replace: true`) regardless of
 * whether there's a meaningful "back" target in this session (there isn't,
 * on a cold direct load of a shared link). The post itself comes from
 * `usePost`, not a feed-cache lookup — decoupling the dialog from feed
 * pagination and making it work from a cold load with no prior fetch at all.
 */
/** `/` and `/posts/:postId` are the same page: opening or closing a post moves between them without leaving it. */
const isHomeFeedPath = (path: string) => path === '/' || /^\/posts\/[^/]+$/.test(path);
const isInsideHomeFeed = (fromPath: string, toPath: string) => isHomeFeedPath(fromPath) && isHomeFeedPath(toPath);

export function HomeFeedPage() {
  const { t } = useTranslation('homeFeed');
  const storedSport = useHomeFeedStore((state) => state.activeSport);
  const setActiveSport = useHomeFeedStore((state) => state.setActiveSport);
  // CLIENT-SESSION-42: no "All" pill; the first held sport until the user picks one. `'all'` below only means "this caller has no sport profile".
  const resolvedSport = useResolvedActiveSport(storedSport, setActiveSport);
  const activeSport: SportKey | 'all' = resolvedSport ?? 'all';
  // FEED-15: the pill goes to the server (posts of that sport, plus posts with no sport) and into the feed's query key.
  const activeSportId = activeSport === 'all' ? undefined : sportIdForKey(activeSport);
  // FEED-16: the feed adds the community of the reader's profile (country and region); it goes to the server and into the feed's query key.
  const feedCommunity = useHomeCommunity();
  // Only used to hand off to the Groups page's own state below (`goToGroup`)
  // — Home Feed never reads the Groups page's selection/sport itself.
  const selectGroupOnGroupsPage = useGroupsPageStore((state) => state.selectGroup);
  const navigate = useNavigate();
  // Source of truth for which post's comment dialog is open — the URL, not
  // local state (FEED-12). `useParams` re-runs on every route match, so this
  // stays in sync with in-app navigation, browser Back/Forward, and a cold
  // direct load alike.
  const { postId: postIdParam } = useParams<{ postId: string }>();
  const activeCommentsPostId = postIdParam !== undefined ? postIdParam : null;
  const openComments = (postId: string) => navigate(`/posts/${postId}`);
  const closeComments = () => navigate('/', { replace: true });
  // Clicking a group post's "> groupname" link — tells the Groups page which
  // group to show (its own `selectGroup` already derives that page's sport
  // pill to match, same as `GroupSpaceSwitcher`'s own click behavior), then
  // navigates there. Deliberately does NOT touch Home Feed's own
  // `activeSport` — the two pages' sport pills are independent.
  const goToGroup = (groupId: number, sportId: number) => {
    selectGroupOnGroupsPage(groupId, sportId);
    navigate('/groups');
  };
  // Which hashtag's results modal is open — still page-local state (unlike
  // activeCommentsPostId above, this one has no URL representation — FEED-6
  // never scoped it that way, and this ticket doesn't expand it). Split into
  // two pieces deliberately: `activeHashtag` also drives
  // useHashtagResultsData's query and must stay set (so its cached posts
  // survive) even while the modal is visually hidden mid-transition to
  // CommentSection — only `isHashtagModalOpen` controls the Dialog's actual
  // visibility. Clearing `activeHashtag` too (i.e. tearing down the query) at
  // the same time as opening comments would make usePost's own
  // findPostInFeedCaches initialData seed (which scans this same query) see
  // an empty list in that same render (a real bug this shape avoids).
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [isHashtagModalOpen, setIsHashtagModalOpen] = useState(false);
  const [isAddSportOpen, setIsAddSportOpen] = useState(false);
  // Bumped on every open (not close) — remounts AddSportModal so its internal
  // form field state starts fresh each time, same reasoning as
  // GroupsPage's createGroupOpenCount for CreateGroupModal.
  const [addSportOpenCount, setAddSportOpenCount] = useState(0);
  // HomeFeedPage renders behind ProtectedRoute (AUTH-4), so user is guaranteed
  // non-null here — same guarantee AppShell already relies on.
  const user = useAuthStore((state) => state.user)!;
  const {
    data,
    isLoading,
    isError,
    toggleLike,
    toggleLikeForPost,
    deletePost,
    createPost,
    isCreatingPost,
    isCreatePostError,
    createPostError,
    currentUserId,
    hasMorePosts,
    isFetchingMorePosts,
    fetchMorePosts,
    isLoadMorePostsError,
    retryPosts,
    isSportsReady,
  } = useHomeFeedData(activeSportId, feedCommunity.community);
  const commentsData = useCommentsData(activeCommentsPostId ?? '', activeCommentsPostId !== null);
  const activeCommentsPostQuery = usePost(
    activeCommentsPostId ?? '',
    activeCommentsPostId !== null,
  );
  const { hideComments } = usePostErrorGuard(
    [activeCommentsPostQuery.error, commentsData.error],
    closeComments,
  );
  const hashtagResultsData = useHashtagResultsData(activeHashtag, activeHashtag !== null);
  const composerTarget = usePostComposerTarget(activeSport, data.sportProfiles);
  const addSportMutation = useAddSportProfile(currentUserId);
  const { resumableProfiles, inactiveSports } = useResumableSports();
  const inactiveSportPill = useInactiveSportPillSelect({
    userId: currentUserId,
    onSelectSport: setActiveSport,
  });
  const sportCatalog = useSportCatalog();
  const availableSports = useMemo(
    () =>
      sportCatalog.data
        .map((sport) => sport.key)
        .filter((key) => !data.sportProfiles.some((sport) => sport.key === key)),
    [sportCatalog.data, data.sportProfiles],
  );

  // SPORT-5: the pill re-reads the catalogue before opening anything, so a sport activated
  // mid-session is not missed and "nothing to add" is stated rather than implied by silence.
  const addSportLauncher = useAddSportLauncher({
    heldSportKeys: data.sportProfiles.map((sport) => sport.key),
    onOpenPicker: () => {
      setAddSportOpenCount((count) => count + 1);
      setIsAddSportOpen(true);
    },
  });

  const sportsByKey = useMemo(
    () =>
      Object.fromEntries(data.sportProfiles.map((sport) => [sport.key, sport])) as Record<
        SportKey,
        SportProfile
      >,
    [data.sportProfiles],
  );

  // The post whose comment thread is open, plus its resolved sport badge —
  // CommentSection shows both in its header/body (design-reference-post-modal.html),
  // same sportId->SportProfile resolution Feed.tsx already does per post.
  // FEED-12: comes from usePost, not a feed-cache lookup — its own
  // `initialData` already seeds from any mounted feed/hashtag-results cache
  // that has this post, and falls through to a real fetch otherwise (a post
  // outside every loaded cache, or a cold `/posts/:id` load).
  const activeCommentsPost = activeCommentsPostQuery.data ?? null;
  // CLIENT-GL-50 part 2: who an `@` can tag. The post box makes a user post (friends), the comments follow the open post.
  const composerMentionSource = usePostMentionSource(null);
  const commentMentionSource = usePostMentionSource(activeCommentsPost?.groupId ?? null, activeCommentsPostId !== null);
  const activeCommentsPostSportKey =
    activeCommentsPost !== null ? sportKeyForId(activeCommentsPost.sportId) : undefined;
  const activeCommentsPostSport =
    activeCommentsPostSportKey !== undefined
      ? (sportsByKey[activeCommentsPostSportKey] ?? null)
      : null;

  // Every modal on this page positions below the sport pill row (user
  // decision) — measured live so it tracks pill wrapping at narrow widths.
  const sportSwitcherRef = useRef<HTMLDivElement>(null);
  const modalAnchorBottom = useAnchorBottom(sportSwitcherRef);

  // CLIENT-SESSION-7: UpcomingMatches' empty-state CTAs. One hook/modal instance shared with
  // Groups/Friends/Matches (create) and its own self-contained Discover modal instance (each
  // rail-hosting page gets one, scoped to that page's own active sport pill).
  const createSessionModalData = useCreateSessionModalData();
  // CLIENT-SESSION-29 revision (2026-09-23) — the modal now pre-fills its own sport dropdown from
  // this seed, falling back to the caller's first held sport when the pill is 'all' (no single
  // sport to seed from).
  const firstOwnedSportId = data.sportProfiles[0]
    ? sportIdForKey(data.sportProfiles[0].key)
    : undefined;
  const discoverModalData = useDiscoverModalData(activeSportId ?? firstOwnedSportId);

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

  return (
    <ModalAnchorProvider value={modalAnchorBottom}>
      <main className="md:py-4">
        {/* The rail cards introduce h2s; give the page its h1 for AT users (HF-8) */}
        <h1 className="sr-only">{t('pageHeading')}</h1>
        {/* CLIENT-MOBILE-SUPPORT-3: below `md` the pill row is hidden (the dropdown is in the header), so its wrapper takes no margin. */}
        <div className="md:mb-4" ref={sportSwitcherRef}>
          <SportSwitcher
            sports={data.sportProfiles}
            active={resolvedSport}
            onChange={setActiveSport}
            maxSports={sportCatalog.data.length || undefined}
            isCheckingCatalog={addSportLauncher.isCheckingCatalog}
            onAddSport={addSportLauncher.launch}
            isDisabled={!isSportsReady}
            inactiveSports={inactiveSports}
            onInactiveSelect={inactiveSportPill.onInactiveSelect}
          />
        </div>
        {inactiveSportPill.nudge && <ReactivateSportNudgeDialog {...inactiveSportPill.nudge} />}
        <CreatePostForm
          currentUser={{
            firstName: user.firstName,
            fullName: displayNameOf(user),
            avatarUrl: user.avatarUrl,
          }}
          onSubmit={(content, { mediaIds }) => {
            createPost(content, composerTarget.buildTarget(), mediaIds);
            composerTarget.reset();
          }}
          sportPicker={composerTarget.sportPicker}
          communityPicker={composerTarget.communityPicker}
          isSubmitting={isCreatingPost}
          isError={isCreatePostError}
          errorText={getCodedErrorMessage(createPostError)}
          onLocationClick={noop}
          onTagSportClick={noop}
          mentionSource={composerMentionSource}
          // Opening a post (`/posts/:id`) and closing it (`/`) keeps this page, and the draft, in place.
          isSamePage={isInsideHomeFeed}
        />
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[1.6fr_1fr]">
          <div className="min-w-0">
            <Feed
              posts={data.posts}
              activeSport={activeSport}
              showSportless
              sportsByKey={sportsByKey}
              currentUserId={currentUserId}
              onToggleLike={toggleLike}
              onHashtagClick={(tag) => {
                setActiveHashtag(tag);
                setIsHashtagModalOpen(true);
              }}
              onDeletePost={deletePost}
              onOpenComments={openComments}
              hasMorePosts={hasMorePosts}
              isFetchingMorePosts={isFetchingMorePosts}
              onLoadMore={fetchMorePosts}
              isLoading={isLoading}
              isError={isError}
              onRetry={retryPosts}
              isLoadMoreError={isLoadMorePostsError}
              groupsById={data.groupsById}
              onGroupClick={goToGroup}
              onOpenSession={discoverModalData.onViewDetails}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-3.5">
            <UpcomingMatches
              matches={data.upcomingMatches}
              activeSport={activeSport}
              sportsByKey={sportsByKey}
              currentUserId={discoverModalData.currentUserId ?? ''}
              onSeeAll={() => navigate('/matches')}
              onViewDetails={discoverModalData.onViewDetails}
              onCreateMatch={createSessionModalData.openCreateModal}
              onJoinMatch={discoverModalData.openDiscoverModal}
              isSportsReady={isSportsReady}
              onParticipationAction={railParticipationAction.onParticipationAction}
              isParticipationActionPending={railParticipationAction.isParticipationActionPending}
            />
            <RailLeaderboard sportId={activeSportId} />
          </div>
        </div>
        <CommentSection
          isOpen={activeCommentsPostId !== null && !hideComments}
          onClose={closeComments}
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
            // FEED-12: toggleLikeForPost takes the already-resolved post
            // directly (from usePost above) rather than re-deriving it from
            // useHomeFeedData's own feed array, which wouldn't find a post
            // reached via a direct link outside the caller's personal feed.
            if (activeCommentsPost !== null) toggleLikeForPost(activeCommentsPost);
          }}
          onHashtagClick={(tag) => {
            // Symmetric with HashtagPostsModal's own "close first" behavior —
            // close the comment dialog before opening the hashtag modal,
            // rather than stacking two dialogs.
            closeComments();
            setActiveHashtag(tag);
            setIsHashtagModalOpen(true);
          }}
        />
        <NoSportsToAddDialog
          isOpen={addSportLauncher.isDialogOpen}
          onClose={addSportLauncher.closeDialog}
          isCatalogUnavailable={addSportLauncher.isCatalogUnavailable}
          onRetry={addSportLauncher.retry}
          isRetrying={addSportLauncher.isCheckingCatalog}
        />
        <AddSportModal
          key={addSportOpenCount}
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
            openComments(postId);
          }}
          hasMorePosts={hashtagResultsData.hasMorePosts}
          isFetchingMorePosts={hashtagResultsData.isFetchingMorePosts}
          onLoadMore={hashtagResultsData.fetchMorePosts}
          isLoading={hashtagResultsData.isLoading}
          isError={hashtagResultsData.isError}
          onRetry={hashtagResultsData.retryPosts}
          isLoadMoreError={hashtagResultsData.isLoadMorePostsError}
        />
        <CreateSessionModal
          key={createSessionModalData.isCreateModalOpen ? 'open' : 'closed'}
          isOpen={createSessionModalData.isCreateModalOpen}
          onClose={closeCreateSessionModal}
          sportsByKey={sportsByKey}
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
          onParticipationAction={discoverModalData.onParticipationAction}
          isParticipationActionPending={discoverModalData.isParticipationActionPending}
          sportsByKey={sportsByKey}
          currentUserId={discoverModalData.currentUserId ?? ''}
          onViewDetails={discoverModalData.onViewDetails}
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
