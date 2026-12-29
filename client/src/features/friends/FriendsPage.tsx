import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { CreateSessionModal } from '@/features/session/components/CreateSessionModal';
import { SessionDetailModal } from '@/features/session/components/SessionDetailModal';
import { SessionDiscoverModal } from '@/features/session/components/SessionDiscoverModal';
import { useSessionParticipationAction } from '@/features/session/hooks/useSessionParticipationAction';
import { useCreateSessionModalData } from '@/features/session/useCreateSessionModalData';
import { useDiscoverModalData } from '@/features/session/useDiscoverModalData';
import { RailLeaderboard } from '@/features/leaderboard/components/RailLeaderboard';
import { PhoneChatSheet } from '@/shared/components/PhoneChatSheet';
import { UpcomingMatches } from '@/shared/components/UpcomingMatches';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { useAddSportProfile } from '@/shared/hooks/useAddSportProfile';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useSportProfiles } from '@/shared/hooks/useSportProfiles';
import { useUpcomingMatches } from '@/shared/hooks/useUpcomingMatches';
import { useAnchorBottom, ModalAnchorProvider } from '@/shared/lib/modalAnchor';
import { sportIdForKey } from '@/features/feed/sportIdMap';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { FriendChatPanel } from './components/FriendChatPanel';
import { FriendProfilePanel } from './components/FriendProfilePanel';
import { useCompactProfile } from './useCompactProfile';
import { FriendPicker } from './components/FriendPicker';
import { FriendRail } from './components/FriendRail';
import { FriendRequestUnavailableDialog } from './components/FriendRequestUnavailableDialog';
import { useFriendsPageData } from './useFriendsPageData';
import { displayNameOf } from '@/shared/lib/displayName';


/**
 * FRIEND-1's page assembly: `AppShell` already renders TopBar/NavTabs (this
 * page only assembles the content area, same convention HF-7 established).
 * Right rail (Upcoming/Trending/Broadcasts) is unchanged from Home
 * Feed/Groups — these three hooks are page-independent already, no
 * dedicated mega page-data hook needed for them here.
 *
 * `UpcomingMatches` is given `activeSport="all"` unconditionally — the
 * design reference's friends-view renders its Upcoming rail unfiltered
 * (`renderUpcoming('upcoming-friends')` with no sport-filter argument),
 * unlike Home Feed/Groups which filter by the shared `activeSport`. This
 * page has no sport switcher at all.
 *
 * CLIENT-NOTIF-5: a clicked friend-request notification navigates here with the
 * counterparty's user id in `location.state.focusPersonId`; `useFriendsPageData`
 * pre-selects them, or reports `focusUnavailable` (request gone / account
 * deactivated) which renders `FriendRequestUnavailableDialog`. The state is
 * stripped from history right after so a reload doesn't re-focus.
 *
 * `FriendContent` (profile + chat) is keyed by `selectedPersonId` so both
 * panels remount on every selection change — resets `FriendProfilePanel`'s
 * local Achievements-collapsed toggle, and (since CHAT-9) is what drives
 * `FriendChatPanel`'s `useDirectChatData` WebSocket connect/disconnect per
 * person, same "remount via key" precedent `GroupChatTab` uses per group.
 *
 * CLIENT-SESSION-7: the only rail-hosting page with no pill row/cover banner to anchor a modal
 * below — `ModalAnchorProvider` here is anchored to the page's own (visually hidden) `h1`
 * instead, which keeps `CreateSessionModal`/`SessionDiscoverModal` positioned just under the
 * TopBar/NavTabs shell like every other page's modals, without adding a visible UI element.
 * `useDiscoverModalData` is seeded with the caller's first held sport (this page has no sport
 * pill to scope it from) — CLIENT-SESSION-29's revision gave the modal its own sport dropdown,
 * so this is only the pre-fill, not a fixed scope like it was before.
 */
export function FriendsPage() {
  const { t } = useTranslation('friends');
  const navigate = useNavigate();
  const location = useLocation();
  // CLIENT-NOTIF-5: a clicked friend-request notification lands here with the
  // counterparty's user id in router state. It's read live (not copied into
  // state) so `useFriendsPageData` can pre-select that person or report
  // `focusUnavailable`; the state persists on this history entry until the
  // "unavailable" dialog is dismissed (`clearFocusState`) or the user navigates
  // away, at which point `focusUnavailable` derives back to false on its own.
  const focusState = location.state as {
    focusPersonId?: string;
    focusReason?: 'created' | 'accepted';
  } | null;
  const focusPersonId = focusState?.focusPersonId;
  const focusReason = focusState?.focusReason;
  const data = useFriendsPageData(focusPersonId, focusReason);
  const clearFocusState = () => navigate(location.pathname, { replace: true, state: null });

  // FRIEND-2: the notification's focus intent is one-shot. Once that person has
  // actually turned up in a friend/request list (`data.focusResolved`), strip
  // the router state — otherwise a later disappearance the user causes (accept
  // the request, then unfriend) would re-trigger `focusUnavailable` and wrongly
  // re-open the "unavailable" dialog. The genuine "gone on arrival" case never
  // resolves, so the state lingers until the dialog's own "Got it" dismiss.
  useEffect(() => {
    if (data.focusResolved) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [data.focusResolved, navigate, location.pathname]);

  const user = useAuthStore((state) => state.user)!;

  const upcomingMatchesQuery = useUpcomingMatches();
  const sportProfilesQuery = useSportProfiles();
  const sportsByKey = useMemo(
    () =>
      Object.fromEntries(sportProfilesQuery.data.map((sport) => [sport.key, sport])) as Record<
        SportKey,
        SportProfile
      >,
    [sportProfilesQuery.data],
  );

  const createSessionModalData = useCreateSessionModalData();
  // CLIENT-SESSION-29 revision (2026-09-23) — this page has no sport pill at all, so the seed is
  // always the caller's first held sport (see HomeFeedPage's identical comment for the full
  // reasoning; here there's no pill value to prefer over it).
  const firstOwnedSportId = sportProfilesQuery.data[0]
    ? sportIdForKey(sportProfilesQuery.data[0].key)
    : undefined;
  const discoverModalData = useDiscoverModalData(firstOwnedSportId);
  // CLIENT-SESSION-9: separate instance from discoverModalData's own — this one backs the rail
  // card's action button, that one backs the Discover modal's result-grid cards.
  const railParticipationAction = useSessionParticipationAction();

  // CLIENT-SESSION-7 follow-up: no existing "Add sport" entry point on this page (no
  // SportSwitcher pill row) — this mutation/list exists solely for the zero-sport-profiles gate
  // inside CreateSessionModal/SessionDiscoverModal, same computation every other page already
  // does for its own SportSwitcher "+" pill.
  const addSportMutation = useAddSportProfile(user.id);

  // CLIENT-MODAL-1: both modals embed the zero-sport-profile gate, which renders
  // `addSportMutation.isError` — so their close has to clear it too, not just
  // AddSportModal's. Each hook's own close already resets the mutation it owns.
  // FriendsPage renders no standalone AddSportModal at all — these two nested gates
  // are the only surfaces here that can show an add-sport error.
  const closeCreateSessionModal = () => {
    addSportMutation.reset();
    createSessionModalData.closeCreateModal();
  };
  const closeDiscoverModal = () => {
    addSportMutation.reset();
    discoverModalData.closeDiscoverModal();
  };
  const sportCatalog = useSportCatalog();
  const availableSports = useMemo(
    () =>
      sportCatalog.data
        .map((sport) => sport.key)
        .filter((key) => !Object.keys(sportsByKey).includes(key)),
    [sportCatalog.data, sportsByKey],
  );

  // CLIENT-MOBILE-SUPPORT-2: below `md` the rail lives in a picker popover; picking a person closes it.
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const selectPersonAndClosePicker = (personId: string) => {
    data.selectPerson(personId);
    setIsPhoneChatOpen(false);
    setIsPickerOpen(false);
  };

  // CLIENT-MOBILE-SUPPORT-4: below `md` the chat opens as a full-screen sheet from a button under the profile.
  const isDesktop = useMinWidth(768);
  const [isPhoneChatOpen, setIsPhoneChatOpen] = useState(false);
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const contentColumn = useRef<HTMLDivElement>(null);
  const profileWrapper = useRef<HTMLDivElement>(null);
  const isProfileCompact = useCompactProfile(contentColumn, profileWrapper, data.selectedPerson?.id);
  const modalAnchorBottom = useAnchorBottom(h1Ref);

  return (
    <ModalAnchorProvider value={modalAnchorBottom}>
      <main className="md:py-4">
        <h1 ref={h1Ref} className="sr-only">
          {t('page.heading')}
        </h1>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[2.1fr_0.9fr]">
          {/* CLIENT-MEDIA-1: one card holding the rail and the content, the same frame as the group page (tabs + content). */}
          <div className="border-hairline flex min-w-0 flex-col gap-3 rounded-xl border-border bg-surface-2 p-3.5 md:h-[calc(100dvh-10.5rem)] md:min-h-[28rem] md:flex-row md:gap-3.5">
            <div className="md:hidden">
              <FriendPicker
                selectedName={data.selectedPerson?.fullName ?? null}
                isOpen={isPickerOpen}
                onOpenChange={setIsPickerOpen}
              >
                <FriendRail
                  className="w-full"
                  query={data.query}
                  onQueryChange={data.setQuery}
                  onClear={data.clearQuery}
                  isAddMode={data.isAddMode}
                  onToggleAddMode={data.toggleAddMode}
                  onBack={data.clearQuery}
                  collapsedSections={data.collapsedSections}
                  onToggleSection={data.toggleSection}
                  friendRequestRows={data.friendRequestRows}
                  totalFriendRequestsCount={data.totalFriendRequestsCount}
                  acceptedFriends={data.acceptedFriends}
                  totalFriendsCount={data.totalFriendsCount}
                  blockedFriends={data.blockedFriends}
                  selectedPersonId={data.selectedPersonId}
                  onSelectPerson={selectPersonAndClosePicker}
                  searchResults={data.searchResults}
                  isSearching={data.isSearching}
                  isSearchError={data.isSearchError}
                />
              </FriendPicker>
            </div>
            {/* The wrapper carries the responsive width: a percentage on the rail itself resolves against a wrapper with no width of its own, so it came out fixed. */}
            <div className="w-(--side-rail-width) shrink-0 max-md:hidden md:min-h-0 md:overflow-y-auto">
              <FriendRail
                className="w-full"
                query={data.query}
                onQueryChange={data.setQuery}
                onClear={data.clearQuery}
                isAddMode={data.isAddMode}
                onToggleAddMode={data.toggleAddMode}
                onBack={data.clearQuery}
                collapsedSections={data.collapsedSections}
                onToggleSection={data.toggleSection}
                friendRequestRows={data.friendRequestRows}
                totalFriendRequestsCount={data.totalFriendRequestsCount}
                acceptedFriends={data.acceptedFriends}
                totalFriendsCount={data.totalFriendsCount}
                blockedFriends={data.blockedFriends}
                selectedPersonId={data.selectedPersonId}
                onSelectPerson={data.selectPerson}
                searchResults={data.searchResults}
                isSearching={data.isSearching}
                isSearchError={data.isSearchError}
              />
            </div>
            <div className="min-w-0 flex-1">
              {(() => {
                const { selectedPerson } = data;
                if (selectedPerson === undefined) {
                  return (
                    <div className="border-hairline flex h-[calc(100dvh-14rem)] min-h-80 items-center justify-center rounded-xl border-border bg-surface-2 text-2sm text-text-muted md:h-full">
                      {t('page.selectPrompt')}
                    </div>
                  );
                }
                const { requestId } = selectedPerson;
                return (
                  <div ref={contentColumn} key={selectedPerson.id} className="flex flex-col gap-3.5 md:h-full md:min-h-0">
                    {/* CLIENT-MOBILE-SUPPORT-2: below `md` the profile keeps its own height (at most 40%, scrolling) and the chat takes the rest, so the composer sits at the bottom of the screen. */}
                    <div ref={profileWrapper} className="shrink-0">
                      <FriendProfilePanel
                        person={selectedPerson}
                        compact={isProfileCompact}
                        sports={data.selectedSports}
                        isSportsLoading={data.isSelectedSportsLoading}
                        onSendRequest={() => data.sendRequest(selectedPerson.id)}
                        onAccept={() => requestId !== null && data.acceptRequest(requestId)}
                        onDecline={() => requestId !== null && data.declineRequest(requestId)}
                        onCancel={() => requestId !== null && data.cancelRequest(requestId)}
                        onUnfriend={() => data.unfriend(selectedPerson.id)}
                        onUnfriendDialogClose={data.resetUnfriend}
                        isUnfriendError={data.isUnfriendError}
                        unfriendErrorText={data.unfriendErrorText}
                        isActionPending={
                          data.isSendingRequest ||
                          data.isAcceptingRequest ||
                          data.isDecliningRequest ||
                          data.isCancellingRequest ||
                          data.isUnfriending
                        }
                      />
                    </div>
                    {isDesktop ? (
                      <div className="min-h-0 flex-1">
                        <FriendChatPanel userId={selectedPerson.id} currentUserId={user.id} />
                      </div>
                    ) : isPhoneChatOpen ? (
                      <PhoneChatSheet
                        title={selectedPerson.fullName}
                        onClose={() => setIsPhoneChatOpen(false)}
                      >
                        <FriendChatPanel userId={selectedPerson.id} currentUserId={user.id} />
                      </PhoneChatSheet>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsPhoneChatOpen(true)}
                        className="border-hairline h-9 w-full cursor-pointer rounded-lg border-border-accent bg-surface-2 text-2sm font-medium text-text-accent focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
                      >
                        {t('chat.open')}
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
          {/* CLIENT-MOBILE-SUPPORT-2: the Upcoming and Leaderboard cards are not shown below `md`. */}
          <div className="flex min-w-0 flex-col gap-3.5 max-md:hidden">
            <UpcomingMatches
              matches={upcomingMatchesQuery.data}
              activeSport="all"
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
            <RailLeaderboard sportId={firstOwnedSportId} />
          </div>
        </div>
        <CreateSessionModal
          key={createSessionModalData.isCreateModalOpen ? 'open' : 'closed'}
          isOpen={createSessionModalData.isCreateModalOpen}
          onClose={closeCreateSessionModal}
          sportsByKey={sportsByKey}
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
        <FriendRequestUnavailableDialog isOpen={data.focusUnavailable} onClose={clearFocusState} />
      </main>
    </ModalAnchorProvider>
  );
}
