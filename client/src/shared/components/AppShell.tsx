import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuthStore } from '@/app/authStore';
import { useJoinFeedbackStore } from '@/app/joinFeedbackStore';
import { usePostErrorDialogStore } from '@/app/postErrorDialogStore';
import { LogoutFailedDialog } from '@/features/auth/components/LogoutFailedDialog';
import { useLogout } from '@/features/auth/useLogout';
import { usePushOpen } from '@/features/notifications/push/usePushOpen';
import { usePushSubscription } from '@/features/notifications/push/usePushSubscription';
import { useChangeEmail } from '@/features/profile/useChangeEmail';
import { useChangePassword } from '@/features/profile/useChangePassword';
import { useCompleteProfilePrompt } from '@/features/profile/useCompleteProfilePrompt';
import { useConfirmationCode } from '@/features/profile/useConfirmationCode';
import { useDeactivateAccount } from '@/features/profile/useDeactivateAccount';
import { useEditProfileSave } from '@/features/profile/useEditProfileSave';
import { useEmailChangeCode } from '@/features/profile/useEmailChangeCode';
import { useEmailVerification } from '@/features/profile/useEmailVerification';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { useUserPreferences } from '@/features/profile/useUserPreferences';
import { InstallAppButton } from '@/shared/components/InstallAppButton';
import { useInstallPrompt } from '@/shared/hooks/useInstallPrompt';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import {
  useNotificationBellData,
  type NotificationRouteHandlers,
} from '@/features/notifications/useNotificationBellData';
import { useNotificationLiveSocket } from '@/features/notifications/useNotificationLiveSocket';
import { useOpenGroupFromNotification } from '@/features/notifications/useOpenGroupFromNotification';
import { RegionCommunityLineContainer } from '@/features/regionCommunity/components/RegionCommunityLineContainer';
import { SessionDetailModal } from '@/features/session/components/SessionDetailModal';
import { useSessionErrorDialog } from '@/features/session/sessionErrors';
import { useSessionDetailModalData } from '@/features/session/useSessionDetailModalData';
import { useSubmitFeedback } from '@/features/feedback/useSubmitFeedback';
import { useActiveSportFavicon } from '@/shared/hooks/useActiveSportFavicon';
import { useMinWidth } from '@/shared/hooks/useMinWidth';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { useSportProfiles } from '@/shared/hooks/useSportProfiles';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { AccountSettingsModal } from './AccountSettingsModal';
import { CompleteProfileDialog } from './CompleteProfileDialog';
import { ChangeEmailDialog } from './ChangeEmailDialog';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { DeactivateAccountDialog } from './DeactivateAccountDialog';
import { AuthLoadingState } from './AuthLoadingState';
import { FeedbackButton } from './FeedbackButton';
import { FeedbackDialog } from './FeedbackDialog';
import { JoinFeedbackDialog } from './JoinFeedbackDialog';
import { PostActionErrorDialog } from './PostActionErrorDialog';
import { NavTabs, type NavTabKey } from './NavTabs';
import { TopBar } from './TopBar';
import { TopBarSportSlotProvider } from './topBarSportSlot';
import { displayNameOf } from '@/shared/lib/displayName';

const pathByTab: Record<NavTabKey, string> = {
  home: '/',
  friends: '/friends',
  groups: '/groups',
  matches: '/matches',
  profile: '/profile',
};

function activeTabFromPath(pathname: string): NavTabKey {
  const entries = Object.entries(pathByTab) as Array<[NavTabKey, string]>;
  const match = entries.find(([, path]) => path !== '/' && pathname.startsWith(path));
  return match ? match[0] : 'home';
}

function initialsOf(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

/**
 * The cross-page shell every route renders inside (layout route): TopBar +
 * NavTabs above the page content, in the mockup's 960px centered frame.
 * NavTabs stays controlled — this is the parent that turns onChange into real
 * navigation, and derives the active tab from the URL. Only rendered inside
 * ProtectedRoute (AUTH-4), so authStore.user is guaranteed non-null here.
 *
 * SPORT-3: also the one place that triggers `useSportCatalog()` and mirrors
 * its result into `sportCatalogStore` — every protected page renders inside
 * this shell. `sportCatalogStore` is read via plain `.getState()` snapshots
 * (not the reactive hook form) in several places that can't call a hook —
 * `groupsPageStore.ts`'s `selectGroup`, most notably — so nothing downstream
 * automatically re-renders when the catalog finishes loading after the fact;
 * a `useEffect`-based sync would still let `<Outlet />`'s first render (same
 * commit, before effects run) see a stale/empty store. Calling
 * `setCatalog` directly in the render body instead (safe — it's a no-op
 * whenever `sportCatalog.data`'s memoized reference hasn't changed, see
 * `sportCatalogStore`'s own comment) plus gating `<Outlet />` behind
 * `sportCatalog.isLoading` (same `AuthLoadingState` idiom `ProtectedRoute`
 * already uses for AUTH-3's session bootstrap) closes the race at its
 * source: by the time any page mounts, the catalog is already in the store.
 *
 * CLIENT-NOTIF-1: also owns a shell-level `SessionDetailModal` instance,
 * fed by the same `useSessionDetailModalData` every page's own in-place
 * "View details" modal already uses — clicking a session-scoped notification
 * opens it as an overlay on whatever page the caller is currently on, no
 * navigation, no page switch (see `useNotificationBellData`'s own comment
 * for why this replaced an earlier `/matches?session={id}` navigation).
 * CLIENT-NOTIF-5: a friend-request notification (`entityType: 'USER'`, U13)
 * instead routes to `/friends` (the one notification type that navigates —
 * that section has no shell-level modal equivalent), passing the counterparty's
 * user id as router `state.focusPersonId` (plus `state.focusReason`, `'created'`
 * or `'accepted'`) so the Friends page can pre-select them — or, for a
 * `'created'` focus only, explain via a dialog that the request is no longer
 * available.
 *
 * CLIENT-SESSION-30: also hosts the one `JoinFeedbackDialog` ("You joined" / "Request sent"),
 * fed by `joinFeedbackStore` — every join, from any page's card or any detail modal, goes through
 * `useJoinSession`, which sets it. A card-driven join also gets an "Open session" button, which
 * opens this shell's own `SessionDetailModal` for that session.
 */
export function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuthStore((state) => state.user)!;
  const {
    logout,
    isPending: isLoggingOut,
    failed: logoutFailed,
    dismissFailure: dismissLogoutFailure,
  } = useLogout({ onSignedOut: () => navigate('/login') });
  // CLIENT-PWA-2: this device's web-push subscription. Signing out first removes it (best effort, bounded), so the next person to sign in on a
  // shared device is never registered, nor sent this account's notifications.
  const push = usePushSubscription();
  const logoutReleasingPush = () => void push.release().finally(logout);
  const sportCatalog = useSportCatalog();
  useSportCatalogStore.getState().setCatalog(sportCatalog.data);

  // NTF-3: live-updates NotificationBell's badge via the unread-count query
  // cache; only rendered here (inside the authenticated shell), matching
  // the fact that every page under it already assumes a logged-in user.
  useNotificationLiveSocket();

  const joinFeedbackKind = useJoinFeedbackStore((state) => state.kind);
  const joinFeedbackOpenSessionId = useJoinFeedbackStore((state) => state.openSessionId);
  const dismissJoinFeedback = useJoinFeedbackStore((state) => state.dismiss);
  const postError = usePostErrorDialogStore((state) => state.error);
  const dismissPostError = usePostErrorDialogStore((state) => state.dismiss);
  const { error: sessionError, onDismiss: dismissSessionError } = useSessionErrorDialog();

  // ACCOUNT-1: the Account Settings modal (opened from TopBar's avatar dropdown) lives here, not on
  // a page — it is reachable from every page.
  // It is mounted only while open, so its draft (and its reference-data queries) reset on every open.
  const [isAccountSettingsOpen, setIsAccountSettingsOpen] = useState(false);
  // CLIENT-FEEDBACK-1: the feedback dialog opens from the nav row (md and up) or the phone TopBar (below md), never both:
  // exactly one entry is rendered. Mounted only while open, so the draft is dropped on every close.
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const feedback = useSubmitFeedback();
  const isWide = useMinWidth(768);
  const openFeedback = () => setIsFeedbackOpen(true);
  const closeFeedback = () => {
    feedback.reset();
    setIsFeedbackOpen(false);
  };
  const profileQuery = useMyProfile();
  const preferencesQuery = useUserPreferences();
  const accountSettingsSave = useEditProfileSave();
  // AUTH-16: asks a user with no country (or a country with regions but no region) to complete the zone.
  // Skippable; shares the Account Settings save, which refreshes the profile and so closes the dialog.
  const completeProfilePrompt = useCompleteProfilePrompt(profileQuery.data);
  // ACCOUNT-4: deactivating one's own account. The confirmation dialog stacks on top of the settings
  // modal (which keeps its unsaved edits, and is where Cancel/Esc returns to) and is mounted only
  // while open, so the typed password never outlives it.
  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);
  // ACCOUNT-6: each dialog's "verify by email" method sends a code bound to its own purpose.
  const deactivateCode = useConfirmationCode('DEACTIVATE');
  const deactivateAccount = useDeactivateAccount({
    // No explicit navigate(): clearing the session makes ProtectedRoute redirect to /login once this
    // render commits, by which time the settings modal (and its unsaved-changes route blocker) is gone.
    onSuccess: () => {
      setIsDeactivateOpen(false);
      setIsAccountSettingsOpen(false);
    },
  });

  const { t } = useTranslation();
  // ACCOUNT-3: changing the password. Same stacking and mount-while-open rule as the deactivate dialog.
  // The session continues on success (the server revokes nothing), so it only closes and confirms.
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const changePasswordCode = useConfirmationCode('CHANGE_PASSWORD');
  const changePassword = useChangePassword({
    onSuccess: () => {
      setIsChangePasswordOpen(false);
      toast.success(t('accountSettings:password.success'));
    },
  });

  // ACCOUNT-7: changing the email, and asking for the verification mail. The change dialog is stacked and
  // mounted only while open like the two above; its hooks live here so a close drops every typed code.
  const [isChangeEmailOpen, setIsChangeEmailOpen] = useState(false);
  const changeEmailCode = useConfirmationCode('CHANGE_EMAIL');
  const newEmailCode = useEmailChangeCode();
  const emailVerification = useEmailVerification();
  const changeEmail = useChangeEmail({
    onSuccess: () => {
      newEmailCode.reset();
      changeEmailCode.reset();
      setIsChangeEmailOpen(false);
      toast.success(t('accountSettings:email.success'));
    },
  });

  // CLIENT-MOBILE-SUPPORT-2: the TopBar's slot for the page's sport dropdown (a state, so the pages re-render once it exists).
  const [sportSlot, setSportSlot] = useState<HTMLElement | null>(null);
  // CLIENT-SHARE-1: `/sessions/:id` (a shared link) opens the session over Home; closing it returns to Home.
  const sharedSession = useMatch('/sessions/:sessionId');
  const routeSessionId = /^[0-9]+$/.test(sharedSession?.params.sessionId ?? '') ? Number(sharedSession?.params.sessionId) : null;
  const [pickedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const selectedSessionId = pickedSessionId ?? routeSessionId;
  const sessionDetailData = useSessionDetailModalData(selectedSessionId, () => setSelectedSessionId(null));
  const sportProfilesQuery = useSportProfiles();
  const sportsByKey = useMemo(
    () =>
      Object.fromEntries(sportProfilesQuery.data.map((sport) => [sport.key, sport])) as Record<
        SportKey,
        SportProfile
      >,
    [sportProfilesQuery.data],
  );

  // CLIENT-BRAND-1: the tab icon follows the page's active sport.
  useActiveSportFavicon(sportsByKey);

  const { canInstall, install } = useInstallPrompt();
  const openGroupFromNotification = useOpenGroupFromNotification(user.id);
  const notificationRoutes: NotificationRouteHandlers = {
    onViewSession: setSelectedSessionId,
    onViewFriendRequests: (personId, kind) =>
      navigate('/friends', { state: { focusPersonId: personId, focusReason: kind } }),
    // CLIENT-NOTIF-9: the post id stays a string (Snowflake id, FEED-14).
    onViewPost: (postId) => navigate(`/posts/${postId}`),
    // CLIENT-GROUP-FUND-3 / CLIENT-GROUP-NOTIF-1: a group notification opens that group on its tab on the Groups page, or the "All" view (groupId null).
    onViewGroup: (groupId, tab) => void openGroupFromNotification(groupId, tab),
  };
  const notificationBell = useNotificationBellData(
    notificationRoutes.onViewSession,
    notificationRoutes.onViewFriendRequests,
    notificationRoutes.onViewPost,
    notificationRoutes.onViewGroup,
  );
  // CLIENT-PWA-2: a tapped web push opens its target through the same routes as a bell click.
  usePushOpen(notificationRoutes);

  if (sportCatalog.isLoading) {
    return <AuthLoadingState />;
  }

  return (
    <div className="mx-auto w-full max-w-frame px-1 pb-8 md:px-4">
      {/* CLIENT-MOBILE-SUPPORT-3: below `md` the TopBar and the main nav are pinned to the top while the page scrolls (z-40: menus,
        popovers and dialogs are z-50, so they stay above). Not on a short screen (a phone in landscape), where two pinned bars would take
        most of the height: there they scroll away with the page. From `md` up nothing is pinned. */}
      <div className="bg-surface-0 max-md:top-0 max-md:z-40 max-md:pb-1 max-md:[@media(min-height:32rem)]:sticky">
        <TopBar
          user={{
            initials: initialsOf(user.firstName, user.lastName),
            name: displayNameOf(user),
            email: user.email,
            avatarUrl: user.avatarUrl ?? null,
          }}
          onLogout={logoutReleasingPush}
          onOpenProfile={() => navigate('/profile')}
          onOpenAccountSettings={() => {
            // A verification done in the mail tab since the last open must show: read the profile again.
            void profileQuery.refetch();
            setIsAccountSettingsOpen(true);
          }}
          installButton={canInstall ? <InstallAppButton onInstall={install} /> : undefined}
          notificationBell={<NotificationBell {...notificationBell} />}
          sportSlotRef={setSportSlot}
          regionLine={<RegionCommunityLineContainer />}
          feedbackButton={isWide ? undefined : <FeedbackButton variant="icon" onClick={openFeedback} />}
        />
        <NavTabs
          active={activeTabFromPath(pathname)}
          onChange={(tab) => navigate(pathByTab[tab])}
          onOpenFeedback={isWide ? openFeedback : undefined}
        />
      </div>
      <TopBarSportSlotProvider value={sportSlot}>
        <Outlet />
      </TopBarSportSlotProvider>

      <LogoutFailedDialog
        isOpen={logoutFailed}
        onRetry={logoutReleasingPush}
        onStay={dismissLogoutFailure}
        isRetrying={isLoggingOut}
      />

      {isFeedbackOpen && (
        <FeedbackDialog
          isOpen
          onClose={closeFeedback}
          onSubmit={(message) => feedback.submit({ message, pagePath: pathname })}
          isSubmitting={feedback.isPending}
          isSent={feedback.isSuccess}
          errorMessage={feedback.errorMessage}
        />
      )}

      {completeProfilePrompt.isOpen && profileQuery.data !== undefined && !isAccountSettingsOpen && (
        <CompleteProfileDialog
          isOpen
          user={profileQuery.data}
          languageCode={preferencesQuery.data?.language ?? null}
          onSave={(payload) =>
            accountSettingsSave.save(payload, {
              onSuccess: () => {
                toast.success(t('accountSettings:saved'));
                // A country without a region is saved as the user chose it: not asked again this session.
                completeProfilePrompt.skip();
              },
            })
          }
          onSkip={() => {
            accountSettingsSave.reset();
            completeProfilePrompt.skip();
          }}
          isSaving={accountSettingsSave.isSaving}
          errorMessage={accountSettingsSave.errorMessage}
          geoErrorCode={accountSettingsSave.geoErrorCode}
        />
      )}

      {isAccountSettingsOpen && profileQuery.data !== undefined && (
        <AccountSettingsModal
          isOpen={isAccountSettingsOpen}
          onClose={() => {
            accountSettingsSave.reset();
            setIsAccountSettingsOpen(false);
          }}
          user={profileQuery.data}
          languageCode={preferencesQuery.data?.language ?? null}
          onSave={(payload, options) =>
            accountSettingsSave.save(payload, {
              onSuccess: () => {
                toast.success(t('accountSettings:saved'));
                // U35: a country the user cleared on purpose is not asked for again this session.
                if (payload.profile.clearCountry === true) completeProfilePrompt.skip();
                options?.onSuccess?.();
              },
            })
          }
          isSaving={accountSettingsSave.isSaving}
          errorMessage={accountSettingsSave.errorMessage}
          geoErrorCode={accountSettingsSave.geoErrorCode}
          onDeactivate={() => setIsDeactivateOpen(true)}
          onChangePassword={() => setIsChangePasswordOpen(true)}
          onChangeEmail={() => setIsChangeEmailOpen(true)}
          emailVerification={emailVerification}
          pushNotifications={push}
        />
      )}

      {isChangeEmailOpen && (
        <ChangeEmailDialog
          isOpen={isChangeEmailOpen}
          onClose={() => {
            changeEmail.reset();
            changeEmailCode.reset();
            newEmailCode.reset();
            setIsChangeEmailOpen(false);
          }}
          currentEmail={profileQuery.data?.email ?? user.email}
          onSubmit={changeEmail.changeEmail}
          isSubmitting={changeEmail.isPending}
          errorMessage={changeEmail.errorMessage}
          errorCode={changeEmail.errorCode}
          codeSubject={changeEmail.codeSubject}
          passwordLockSeconds={changeEmail.passwordLockSeconds}
          codeSender={changeEmailCode}
          newEmailSender={newEmailCode}
          onClearError={changeEmail.reset}
        />
      )}

      {isChangePasswordOpen && (
        <ChangePasswordDialog
          isOpen={isChangePasswordOpen}
          onClose={() => {
            changePassword.reset();
            changePasswordCode.reset();
            setIsChangePasswordOpen(false);
          }}
          onSubmit={changePassword.changePassword}
          isSubmitting={changePassword.isPending}
          errorMessage={changePassword.errorMessage}
          errorCode={changePassword.errorCode}
          passwordLockSeconds={changePassword.passwordLockSeconds}
          hasEmail={user.email !== null}
          codeSender={changePasswordCode}
        />
      )}

      {isDeactivateOpen && (
        <DeactivateAccountDialog
          isOpen={isDeactivateOpen}
          onClose={() => {
            deactivateAccount.reset();
            deactivateCode.reset();
            setIsDeactivateOpen(false);
          }}
          onConfirm={deactivateAccount.deactivate}
          isSubmitting={deactivateAccount.isPending}
          errorMessage={deactivateAccount.errorMessage}
          errorCode={deactivateAccount.errorCode}
          passwordLockSeconds={deactivateAccount.passwordLockSeconds}
          hasEmail={user.email !== null}
          codeSender={deactivateCode}
        />
      )}

      <SessionDetailModal
        isOpen={selectedSessionId !== null}
        onClose={() => {
          // CLIENT-MODAL-1: this dialog reopens for a different session, so a failed
          // join/leave/cancel would otherwise surface against the next one opened.
          sessionDetailData.resetActionErrors();
          setSelectedSessionId(null);
          if (routeSessionId !== null) navigate('/', { replace: true });
        }}
        session={sessionDetailData.selectedSession}
        sportsByKey={sportsByKey}
        sessionAttributeSchema={sessionDetailData.sessionAttributeSchema}
        refBaseSchema={sessionDetailData.refBaseSchema}
        isLoading={sessionDetailData.isSessionLoading}
        isError={sessionDetailData.isSessionError}
        loadError={sessionDetailData.sessionLoadError}
        participants={sessionDetailData.participants}
        isParticipantsLoading={sessionDetailData.isParticipantsLoading}
        isParticipantsError={sessionDetailData.isParticipantsError}
        result={sessionDetailData.result}
        recordCommands={sessionDetailData.recordCommands}
        seasonArea={sessionDetailData.seasonArea}
        share={sessionDetailData.share}
        mentionSource={sessionDetailData.mentionSource}
        currentUserId={sessionDetailData.currentUserId}
        canManage={sessionDetailData.canManage}
        selectedCompletionLocation={sessionDetailData.selectedCompletionLocation}
        onOpenCompletionLocationPicker={sessionDetailData.onOpenCompletionLocationPicker}
        completionLocationPicker={sessionDetailData.completionLocationPicker}
        completionFavorites={sessionDetailData.completionFavorites}
        onClearCompletionLocation={sessionDetailData.onClearCompletionLocation}
        refChoiceSource={sessionDetailData.detailRefChoiceSource}
        onUpdateSession={sessionDetailData.onUpdateSession}
        isUpdatingSession={sessionDetailData.isUpdatingSession}
        isUpdateSessionError={sessionDetailData.isUpdateSessionError}
        updateSessionErrorText={sessionDetailData.updateSessionErrorText}
        isScheduleConfirmOpen={sessionDetailData.isScheduleConfirmOpen}
        onScheduleConfirmOpenChange={sessionDetailData.onScheduleConfirmOpenChange}
        onSchedule={sessionDetailData.onSchedule}
        isScheduling={sessionDetailData.isScheduling}
        isScheduleError={sessionDetailData.isScheduleError}
        scheduleErrorText={sessionDetailData.scheduleErrorText}
        onJoin={sessionDetailData.onJoin}
        isJoining={sessionDetailData.isJoining}
        isJoinError={sessionDetailData.isJoinError}
        onLeave={sessionDetailData.onLeave}
        isLeaving={sessionDetailData.isLeaving}
        isLeaveError={sessionDetailData.isLeaveError}
        onConfirmCancel={sessionDetailData.onConfirmCancel}
        isCancelling={sessionDetailData.isCancelling}
        isCancelError={sessionDetailData.isCancelError}
        cancelErrorText={sessionDetailData.cancelErrorText}
        requestedParticipants={sessionDetailData.requestedParticipants}
        isRequestedParticipantsLoading={sessionDetailData.isRequestedParticipantsLoading}
        isRequestedParticipantsError={sessionDetailData.isRequestedParticipantsError}
        onApproveParticipant={sessionDetailData.onApproveParticipant}
        isApprovingParticipant={sessionDetailData.isApprovingParticipant}
        onRejectParticipant={sessionDetailData.onRejectParticipant}
        isRejectingParticipant={sessionDetailData.isRejectingParticipant}
        onToggleLike={sessionDetailData.onToggleLike}
        isTogglingLike={sessionDetailData.isTogglingLike}
        currentUser={{ fullName: displayNameOf(user), avatarUrl: user.avatarUrl }}
        comments={sessionDetailData.comments}
        isCommentsLoading={sessionDetailData.isCommentsLoading}
        isCommentsError={sessionDetailData.isCommentsError}
        isCommentsForbidden={sessionDetailData.isCommentsForbidden}
        hasMoreComments={sessionDetailData.hasMoreComments}
        isFetchingMoreComments={sessionDetailData.isFetchingMoreComments}
        onFetchMoreComments={sessionDetailData.onFetchMoreComments}
        onAddComment={sessionDetailData.onAddComment}
        onAddCommentReply={sessionDetailData.onAddCommentReply}
        isPostingComment={sessionDetailData.isPostingComment}
        onDeleteComment={sessionDetailData.onDeleteComment}
        onToggleCommentLike={sessionDetailData.onToggleCommentLike}
      />

      <JoinFeedbackDialog
        kind={joinFeedbackKind}
        onDismiss={dismissJoinFeedback}
        onOpenSession={
          joinFeedbackOpenSessionId === null
            ? undefined
            : () => {
                // Closes the pop-up and opens this shell's detail modal (the same one a session
                // notification opens) for the session whose card fired the join.
                setSelectedSessionId(joinFeedbackOpenSessionId);
                dismissJoinFeedback();
              }
        }
      />

      <PostActionErrorDialog error={postError} onDismiss={dismissPostError} />
      <PostActionErrorDialog
        error={sessionError}
        onDismiss={dismissSessionError}
        i18nOverridePrefix="sharedDialogs:sessionActionError"
      />
    </div>
  );
}
