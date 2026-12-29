import { useTranslation } from 'react-i18next';
import { useAuthGate } from '@/shared/auth/useAuthGate';
import { EmptyHint } from '@/shared/components/EmptyHint';
import {
  IconChevronDown,
  IconCheck,
  IconClock,
  IconHeart,
  IconHeartFilled,
  IconLoader2,
  IconLogout,
  IconUserPlus,
  IconUsers,
  IconMapPin,
  IconX,
  type Icon,
} from '@tabler/icons-react';
import i18next from 'i18next';
import { useMemo, useRef, useState } from 'react';
import { sportKeyForId } from '@/features/feed/sportIdMap';
import type { Comment } from '@/features/feed/types';
import { SportIcon } from '@/shared/components/SportIcon';
import { UserName } from '@/shared/components/UserName';
import { ResourceUnavailable } from '@/shared/components/ResourceUnavailable';
import { getApiError } from '@/shared/lib/apiError';
import { getSportLabelForId } from '@/shared/lib/sportProfileFromId';
import { getRampBadgeClasses, getRampFillClass } from '@/shared/lib/rampStyles';
import { UNCAPPED_CAPACITY } from '@/shared/lib/sessionCapacity';
import {
  getParticipationAction,
  type ParticipationActionKind,
} from '@/shared/lib/sessionParticipation';
import { getSessionStatusLabel, SESSION_STATUS_CLASSES } from '@/shared/lib/sessionStatus';
import { useNow } from '@/shared/hooks/useNow';
import { formatCountdownSpan } from '@/shared/lib/countdown';
import { LEAVE_CUTOFF_MINUTES } from '@/shared/lib/leaveCutoff';
import { formatSessionHeaderDateTime, formatStartTime } from '@/shared/lib/startTime';
import { cn } from '@/shared/lib/utils';
import type { ResolvedSportAttributeSchema, SportKey, SportProfile } from '@/shared/types/sport';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { focusFirstUnsent } from '@/shared/lib/focusFirstUnsent';
import { UnsavedPostConfirmDialog } from '@/shared/components/UnsavedPostConfirmDialog';
import { useCloseWithDraftGuard, useDraftRegistry } from '@/shared/hooks/useCloseWithDraftGuard';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import type { LocationPickerProps } from '@/features/location/components/LocationPicker';
import type { Location } from '@/shared/types/location';
import type { Session, SessionParticipant, SessionStatus, SessionShareData, UpdateSessionPayload } from '../types';
import type { MentionSource } from '@/shared/components/MentionInput';
import { directionsUrl } from '@/shared/lib/mapsLinks';
import { SessionCommentSection } from './SessionCommentSection';
import {
  ConfirmCancelRequestDialog,
  ConfirmCancelSessionDialog,
  ConfirmLeaveDialog,
  SessionReadinessDialog,
} from './SessionConfirmDialogs';
import { SessionDetailSections, type CompletionFavorites } from './SessionDetailSections';
import { SessionFormSection } from './SessionFormSection';
import { SessionResultDialog } from './SessionResultDialog';
import { SessionResultSection } from './SessionResultSection';
import { ShareSessionButton } from './ShareSessionButton';
import { ShareSessionDialog } from './ShareSessionDialog';
import type { RecordCommandsData } from '../hooks/useRecordCommands';
import type { SessionResultData } from '../hooks/useSessionResultData';
import { missingForSession } from '../sessionReadiness';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { SessionSeasonArea } from '@/features/groups/seasons/components/SessionSeasonArea';
import type { SessionSeasonAreaData } from '@/features/groups/seasons/seasonAreaState';

/** A group session can be cancelled until it ends (the server answers `409 SESSION_NOT_CANCELLABLE` for COMPLETED and CANCELLED). */
const CANCELLABLE_STATUSES: ReadonlySet<SessionStatus> = new Set<SessionStatus>(['PREPARING', 'SCHEDULED', 'ONGOING']);
/** CLIENT-SESSION-87: a standalone session is cancellable only before it starts (the server refuses `ONGOING`). */
const STANDALONE_CANCELLABLE_STATUSES: ReadonlySet<SessionStatus> = new Set<SessionStatus>(['PREPARING', 'SCHEDULED']);

interface SessionDetailModalProps {
  /** i18next `"namespace:key.path"` prefix that overrides this component's copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
  isOpen: boolean;
  onClose: () => void;

  session: Session | undefined;
  isLoading: boolean;
  isError: boolean;
  /** CLIENT-ERR-7: the raw detail-load failure; a 404 / 403 shows the matching "unavailable" state instead of the generic line. */
  loadError?: unknown;

  participants: SessionParticipant[];
  isParticipantsLoading: boolean;
  isParticipantsError: boolean;

  /** CLIENT-GL-38: the Result section's data (the sport's record schema, who may edit, the saved records);
   * absent = no Result section (stories and tests that do not exercise it). */
  result?: SessionResultData;

  /** CLIENT-GL-39: the record commands of the comment box; absent = every text is a normal comment. */
  recordCommands?: RecordCommandsData;

  currentUserId: string;
  /** Creator (standalone) or owner/admin (group-linked) — resolved by the caller, same
   * canManageMembers-derived gate the create flow uses. */
  canManage: boolean;
  /** CLIENT-SESSION-67: the season area of a group session's bottom bar (left-aligned); `null` or absent shows none (a standalone session, a viewer outside the group). */
  seasonArea?: SessionSeasonAreaData | null;

  /** CLIENT-SESSION-10: the header's sport chip — same shape/lookup `SessionCard` already
   * uses (`sportKeyForId(session.sportId)` → `sportsByKey[key]`). Every page rendering this modal
   * already computes this for its own cards, so it's a prop, not a query owned here. Absent entry
   * (the viewer has no profile for that sport, or the catalog hasn't resolved it) hides the chip
   * — same "sport !== undefined &&" precedent SessionCard already established, not a new one. */
  sportsByKey: Record<SportKey, SportProfile>;

  /** CLIENT-SESSION-16: the resolved session attribute schema (A17) for `session.sportId`, from
   * the page-data hook's `useSessionAttributeSchema`. `null` when the sport's sessions carry no
   * attributes or the session query hasn't resolved yet. Paired with `session.attributes` to
   * render a read-only term/value summary; `SessionAttributesSummary` renders nothing when there
   * is nothing to show, so this needs no separate visibility gate. */
  sessionAttributeSchema?: ResolvedSportAttributeSchema | null;
  /** SPORT-16: the resolved *profile* schema for `session.sportId`, for `#ref`→base `layout`
   * inheritance in the read view. `null` / absent → no inheritance, defaults render. */
  refBaseSchema?: ResolvedSportAttributeSchema | null;

  /** CLIENT-SESSION-34: per-section editing of a PREPARING session (host only). The location picked in
   * the Where editor, its picker, and its favourites dropdown data — page-owned like the create form's. */
  selectedCompletionLocation: Location | null;
  onOpenCompletionLocationPicker: () => void;
  completionLocationPicker: LocationPickerProps;
  completionFavorites: CompletionFavorites;
  onClearCompletionLocation: () => void;
  /** The creator's profile attributes — the `#ref` choice source of the Session detail editor. */
  refChoiceSource?: Record<string, unknown> | null;
  /** Saves one section's fields; `onDone` runs once it succeeded. */
  onUpdateSession: (payload: UpdateSessionPayload, onDone: () => void) => void;
  isUpdatingSession: boolean;
  isUpdateSessionError: boolean;
  /** A specific line for a coded failure (e.g. gender slots over the open ones); absent = the generic one. */
  updateSessionErrorText?: string;

  /** CLIENT-SESSION-34: "Mark it scheduled" and its confirmation popup (the "Are you ready?" complete
   * variant), which also opens by itself when a save completes the last missing field. */
  isScheduleConfirmOpen: boolean;
  onScheduleConfirmOpenChange: (open: boolean) => void;
  onSchedule: () => void;
  isScheduling: boolean;
  isScheduleError: boolean;
  scheduleErrorText?: string;

  onJoin: () => void;
  isJoining: boolean;
  isJoinError: boolean;

  onLeave: () => void;
  isLeaving: boolean;
  isLeaveError: boolean;

  onConfirmCancel: (reason: string) => void;
  isCancelling: boolean;
  isCancelError: boolean;
  /** SESSION-114: the localized line for a coded cancel refusal; absent shows the generic `detail.cancelSessionError`. */
  cancelErrorText?: string;

  /** CLIENT-SESSION-4: REQUESTED participants awaiting approval — parent gates the underlying
   * query on `canManage` too, so this stays empty (and the section stays hidden) for anyone else. */
  requestedParticipants: SessionParticipant[];
  isRequestedParticipantsLoading: boolean;
  isRequestedParticipantsError: boolean;
  onApproveParticipant: (userId: string) => void;
  isApprovingParticipant: boolean;
  onRejectParticipant: (userId: string, reason: string) => void;
  isRejectingParticipant: boolean;

  /** Likes/unlikes the session's own SESSION_POST anchor — reads state from
   * `session.likeCount`/`session.isLikedByCurrentUser` (SESSION-10 "post-ship addition"). */
  onToggleLike: () => void;
  isTogglingLike: boolean;

  /** CLIENT-SESSION-8: the caller's own identity for the comment composer avatar — same
   * `{ fullName, avatarUrl }` shape `CreatePostForm` already takes, sourced from the page's own
   * `useAuthStore` read rather than threaded through the page-data hook. */
  currentUser: { fullName: string; avatarUrl: string | null } | undefined;
  comments: Comment[];
  isCommentsLoading: boolean;
  isCommentsError: boolean;
  isCommentsForbidden: boolean;
  hasMoreComments: boolean;
  isFetchingMoreComments: boolean;
  onFetchMoreComments: () => void;
  onAddComment: (content: string) => void;
  onAddCommentReply: (parentCommentId: number, content: string) => void;
  isPostingComment: boolean;
  onDeleteComment: (comment: Comment) => void;
  onToggleCommentLike: (comment: Comment) => void;
  /** CLIENT-GL-50: the people an `@` in a comment or reply offers. */
  mentionSource?: MentionSource;

  /** CLIENT-SESSION-49: the Share button and dialog of a standalone session; absent = no Share button. */
  share?: SessionShareData;
}

function initialsFor(fullName: string): string {
  return fullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** `(host)` / `(you)` / `(host, you)` — muted qualifier next to a roster chip's name, kept as a
 * separate text node from the name itself (not concatenated in the same string) so the name
 * alone stays queryable by exact text. */
function rosterQualifier(
  isHost: boolean,
  isYou: boolean,
  t: (key: string) => string,
): string | null {
  if (isHost && isYou) return t('detail.qualifier.hostAndYou');
  if (isHost) return t('detail.qualifier.host');
  if (isYou) return t('detail.qualifier.you');
  return null;
}

/** CLIENT-SESSION-37: the capacity bar under the Players header (nothing for an uncapped session). */
function PlayersMeter({
  session,
  rampColor,
}: {
  session: Session;
  rampColor: Parameters<typeof getRampFillClass>[0];
}) {
  // A group session shows no capacity (as on its card): no bar either.
  if (session.capacity === UNCAPPED_CAPACITY || session.groupId !== null) return null;
  return (
    <div className="h-1.25 overflow-hidden rounded-full bg-surface-1">
      <div
        className={cn('h-full rounded-full', getRampFillClass(rampColor))}
        style={{ width: `${Math.min(100, (session.participantCount / session.capacity) * 100)}%` }}
      />
    </div>
  );
}

function PlayersStatus({
  isLoading,
  isError,
  loadingText,
  errorText,
}: {
  isLoading: boolean;
  isError: boolean;
  loadingText: string;
  errorText: string;
}) {
  return (
    <>
      {isLoading && <p className="text-2xs text-text-muted">{loadingText}</p>}
      {isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {errorText}
        </p>
      )}
    </>
  );
}

/** The collapsed Players preview: decorative avatars, no names. */
function PlayersAvatarStack({ participants }: { participants: SessionParticipant[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
      {participants.map((participant) => (
        <Avatar
          key={participant.id}
          className="border-hairline size-7 shrink-0 border-border"
          title={participant.userFullName}
        >
          {participant.userAvatarUrl !== null && (
            <AvatarImage src={participant.userAvatarUrl} alt="" />
          )}
          <AvatarFallback className="text-2xs">
            {initialsFor(participant.userFullName)}
          </AvatarFallback>
        </Avatar>
      ))}
    </div>
  );
}

/** The expanded Players roster: one chip per participant. */
function PlayersRoster({
  participants,
  session,
  currentUserId,
  t,
}: {
  participants: SessionParticipant[];
  session: Session;
  currentUserId: string;
  t: (key: string) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {participants.map((participant) => {
        const qualifier = rosterQualifier(
          participant.userId === session.createdBy,
          participant.userId === currentUserId,
          t,
        );
        return (
          <div
            key={participant.id}
            className="border-hairline flex items-center gap-1.5 rounded-full border-border bg-surface-2 py-1 pr-2.5 pl-1"
          >
            <Avatar className="size-5.5 shrink-0">
              {participant.userAvatarUrl !== null && (
                <AvatarImage src={participant.userAvatarUrl} alt="" />
              )}
              <AvatarFallback className="text-2xs">
                {initialsFor(participant.userFullName)}
              </AvatarFallback>
            </Avatar>
            <span className="text-2xs whitespace-nowrap text-text-primary">
              <UserName userId={participant.userId} name={participant.userFullName} />
            </span>
            {qualifier !== null && (
              <span className="text-2xs whitespace-nowrap text-text-muted">{qualifier}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const PARTICIPATION_ACTION_ICON: Record<ParticipationActionKind, Icon> = {
  JOIN: IconUserPlus,
  ACCEPT: IconCheck,
  CANCEL: IconX,
  LEAVE: IconLogout,
};

/** CLIENT-SESSION-10: a participation action button's contents — an idle icon + label, swapped
 * for a spinner + the kind's pending label while its mutation is in flight. The button's own
 * accessible name is the visible text alone (the icon/spinner are `aria-hidden`), so it stays
 * "Join"/"Accept"/etc. at rest — pending state only changes what's rendered, tests that assert by
 * idle name are unaffected. `motion-reduce:animate-none` respects the a11y baseline. */
function ActionButtonContent({
  Icon: ActionIcon,
  isPending,
  pendingLabel,
  idleLabel,
}: {
  Icon: Icon;
  isPending: boolean;
  pendingLabel: string;
  idleLabel: string;
}) {
  if (isPending) {
    return (
      <>
        <IconLoader2
          className="size-4 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        {pendingLabel}
      </>
    );
  }
  return (
    <>
      <ActionIcon className="size-4" aria-hidden="true" />
      {idleLabel}
    </>
  );
}

/**
 * CLIENT-SESSION-1's session detail — full info, participants, and the real actions the list
 * card doesn't have room for: join/accept/decline/cancel/leave. Presentational and controlled:
 * the parent (`useMatchesPageData`) owns every query/mutation and passes state + callbacks down.
 * (Cancelling the session itself — `canManage`/`onConfirmCancel` — was a modal action here through
 * CLIENT-SESSION-10; its button was removed post-ship, user decision, this modal no longer renders
 * it. `onConfirmCancel`/`isCancelling`/`isCancelError` stay in the prop contract unused, rather
 * than rippling the removal through `useSessionDetailModalData` and all 6 render sites, since only
 * the button's presence in this modal was asked to go, not the capability. `canManage` itself is
 * no longer unused as of CLIENT-SESSION-21 — it now also gates `SessionPreparingCompletion`.
 * CLIENT-GROUP-SESSION-1 brings cancelling back for a **group** session only: `canManage` (the host or a group owner/admin)
 * sees "Cancel session" while it is PREPARING, SCHEDULED or ONGOING, and `onConfirmCancel`/`isCancelling`/`isCancelError`
 * are used for it; a standalone session still has no cancel button.)
 *
 * CLIENT-SESSION-9 replaced the old "isJoined" derivation (`participants.some(...JOINED)` — a
 * false negative for anyone INVITED/REQUESTED, since `participants` only ever holds JOINED rows
 * for a non-manager caller) with `session.callerParticipation`, driving a 4-state action area:
 * null/LEFT -> Join, INVITED -> Accept + Decline, REQUESTED -> Cancel, JOINED -> Leave. Accept
 * reuses the existing `onJoin`/`isJoining` props (an invitee's own join call always resolves
 * straight to JOINED); Decline/Cancel reuse the existing `onLeave`/`isLeaving` props (SESSION-9
 * widened `leaveSession` to accept INVITED/REQUESTED rows too) — no prop-signature change from
 * CLIENT-SESSION-1.
 *
 * CLIENT-SESSION-4 adds a "Waiting for approval" section between Players and the participation
 * action row, mirroring `GroupMembersTab`'s empty-hides pattern: it only renders when
 * `requestedParticipants` is non-empty AND `canJoinOrLeave` (SCHEDULED/ONGOING) — the backend
 * rejects approve/reject once a session is CANCELLED (same reason cancelling a session is blocked
 * on COMPLETED/CANCELLED), so this doesn't show buttons that would only ever 400. The parent also
 * gates the underlying query on `canManage`, so a non-manager caller never even fetches it — same
 * reasoning as the group module's own approval-queue gating. Reject reveals an inline
 * optional-reason box per row, not a second nested Dialog/Popover — see `CreateSessionModal`'s
 * notes on why that pattern breaks here. Approve is immediate.
 *
 * CLIENT-SESSION-8 adds a "Discussion" section (`SessionCommentSection`) — an inline block, not a
 * second nested Dialog (same nesting constraint noted above), unlike Post's own `CommentSection`.
 * Visibility stayed `isCommentsForbidden`-gated rather than switched to `callerParticipation` once
 * CLIENT-SESSION-9 shipped it — a 403 from the backend on the comments fetch remains the real gate
 * (e.g. a REQUESTED caller isn't a participant yet and still shouldn't see the thread), and
 * `SessionCommentSection` renders nothing when it's true.
 *
 * CLIENT-SESSION-10 (design-reference-session-modal.html) is a UX/UI pass on top of all the above,
 * not a behavior change to any of it: custom header (sport chip + truncating title, replacing the
 * generic centered `DialogHeader` — same "build a custom header" precedent `CommentSection`'s own
 * dialog already set for a header shape that doesn't fit a single centered title), a capacity
 * meter, Players/Waiting-for-approval sections made collapsible (page-local `useState`, per
 * `client/CLAUDE.md`), the approval queue wrapped in an amber card (the first real use of the
 * amber token CLAUDE.md already reserves app-wide for warning semantics), icons + a loading
 * spinner on the participation action buttons, and the comment composer relocated out of
 * `SessionCommentSection` (now `SessionCommentComposer`, its own component) into a non-scrolling,
 * centered footer — mirroring `CommentSection`'s own precedent for a composer row pinned outside
 * the `overflow-y-auto` body. The "Participants" section is renamed "Players" — a deliberate copy
 * change from the design reference, not a mechanical rename; its `aria-label` follows suit.
 * Approve/Reject deliberately keep their existing plain-text treatment — this pass's icon scope
 * was Join/Accept/Decline/Cancel/Leave only. A JOINED session creator never sees Leave (they'd
 * have managed via Cancel session; now that's gone, they simply have no participation action —
 * post-ship refinement, same day).
 *
 * CLIENT-SESSION-34 replaced CLIENT-SESSION-21's `SessionPreparingCompletion` block and the always-open
 * location / fee / description / attributes rows with `SessionDetailSections`: Overview, When, Where,
 * Who, Cost (and the sport's Session detail), each collapsible and, for the host of a `PREPARING`
 * session, editable one section at a time. A `PREPARING` session also shows an amber banner to every
 * viewer; the host additionally sees what is still missing and a "Mark it scheduled" button in the
 * footer (disabled until nothing is missing) that opens the "Are you ready?" confirmation.
 */
export function SessionDetailModal({
  isOpen,
  onClose,
  session,
  isLoading,
  isError,
  loadError,
  participants,
  isParticipantsLoading,
  isParticipantsError,
  result,
  recordCommands,
  currentUserId,
  canManage,
  seasonArea,
  onConfirmCancel,
  isCancelling,
  isCancelError,
  cancelErrorText,
  sportsByKey,
  sessionAttributeSchema,
  refBaseSchema,
  selectedCompletionLocation,
  onOpenCompletionLocationPicker,
  completionLocationPicker,
  completionFavorites,
  onClearCompletionLocation,
  refChoiceSource,
  onUpdateSession,
  isUpdatingSession,
  isUpdateSessionError,
  updateSessionErrorText,
  isScheduleConfirmOpen,
  onScheduleConfirmOpenChange,
  onSchedule,
  isScheduling,
  isScheduleError,
  scheduleErrorText,
  onJoin,
  isJoining,
  isJoinError,
  onLeave,
  isLeaving,
  isLeaveError,
  requestedParticipants,
  isRequestedParticipantsLoading,
  isRequestedParticipantsError,
  onApproveParticipant,
  isApprovingParticipant,
  onRejectParticipant,
  isRejectingParticipant,
  onToggleLike,
  isTogglingLike,
  currentUser,
  comments,
  isCommentsLoading,
  isCommentsError,
  isCommentsForbidden,
  hasMoreComments,
  isFetchingMoreComments,
  onFetchMoreComments,
  onAddComment,
  onAddCommentReply,
  isPostingComment,
  onDeleteComment,
  onToggleCommentLike,
  mentionSource,
  share,
  i18nOverridePrefix,
}: SessionDetailModalProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  // CLIENT-SHARE-1: a signed-out visitor reads the session; the discussion is hidden (it is members-only) and says so.
  const gate = useAuthGate();
  const { t: tShare } = useTranslation('share');
  /** Which requested-participant row currently has its reject-reason box open — only one at a
   * time, same "no native confirm dialog, inline reveal" idiom this modal already used for the
   * (now-removed) cancel-session reason reveal. */
  const [rejectingUserId, setRejectingUserId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isPlayersCollapsed, setIsPlayersCollapsed] = useState(false);
  /** Read-only mode only: its Players section starts collapsed. */
  const [isPlayersOpen, setIsPlayersOpen] = useState(false);
  const [isApprovalCollapsed, setIsApprovalCollapsed] = useState(false);
  /** CLIENT-GL-38: the record dialog, a sibling Dialog of this one (a nested popup misbehaves here). */
  const [isResultDialogOpen, setIsResultDialogOpen] = useState(false);
  /** CLIENT-GL-51: which participation confirmation is open (leaving, or withdrawing a join request). */
  const [confirming, setConfirming] = useState<'leave' | 'cancel' | 'cancelSession' | null>(null);
  // Ticks once a second while the start is still ahead: it drives the header countdown and makes the Leave
  // button disappear by itself at the cutoff (SESSION-65). A session that has begun needs no timer.
  const isStartAhead =
    isOpen && session !== undefined && (session.status === 'SCHEDULED' || session.status === 'PREPARING');
  const now = useNow(1000, isStartAhead);

  // SESSION-9/CLIENT-SESSION-9: derived from `session.callerParticipation`, not a lookup into
  // `participants` (which only ever holds JOINED rows for a non-manager — see the Players
  // section below).
  const participationAction = session !== undefined ? getParticipationAction(session, now) : null;
  // CLIENT-SESSION-21: PREPARING is fully joinable (SESSION-24) — approve/reject aren't blocked
  // on it either (backend only rejects CANCELLED), so this gate must include it too.
  const canJoinOrLeave =
    session !== undefined &&
    (session.status === 'SCHEDULED' ||
      session.status === 'ONGOING' ||
      session.status === 'PREPARING');

  const title =
    session === undefined
      ? t('detail.defaultTitle')
      : (session.title ??
        t('card.defaultTitle', { sport: getSportLabelForId(session.sportId, session.sportName) }));
  const sportKey = session !== undefined ? sportKeyForId(session.sportId) : undefined;
  const sport = sportKey !== undefined ? sportsByKey[sportKey] : undefined;

  const isAcceptOrJoin =
    participationAction?.kind === 'JOIN' || participationAction?.kind === 'ACCEPT';
  // A JOINED creator (the normal case: creating a session also joins it) doesn't get the plain
  // participant Leave action — walking away from a session that still lists them as its creator
  // via the same "Leave" a regular participant uses isn't the intended flow (user decision).
  const isLeaveHiddenForCreator =
    participationAction?.kind === 'LEAVE' &&
    session !== undefined &&
    session.createdBy === currentUserId;

  const loadCategory =
    isError && loadError !== undefined ? getApiError(loadError).category : undefined;
  // CLIENT-SESSION-34: what a PREPARING session still needs before it can be scheduled.
  const missing =
    session !== undefined && session.status === 'PREPARING' ? missingForSession(session) : [];
  // CLIENT-SESSION-37: everyone who cannot edit the session (a viewer, or the host once it is no longer
  // PREPARING) gets the read-only mode: Session information and Players, both collapsed.
  const readOnly = session !== undefined && !(canManage && session.status === 'PREPARING');
  // CLIENT-SESSION-49: every viewer of a public standalone session may share it, in any status and whatever their own
  // participation; a private one is not shareable (SESSION-69): no button. CLIENT-GROUP-SESSION-3: a group session is shareable
  // too, by any member of the group (whoever can open it is one: the server refuses the detail to everyone else), with the group's members.
  const canShare = share !== undefined && session !== undefined && (session.groupId !== null || session.isPublic);
  const shareButton = canShare ? (
    <ShareSessionButton i18nOverridePrefix={i18nOverridePrefix} sessionId={session.id} kind={share.kind} onShareWithFriends={share.onOpen} />
  ) : undefined;
  // `participants` holds the JOINED rows only (the first page, 20): which friends the Share dialog labels "Joined".
  // CLIENT-SESSION-87: the host cancels a standalone session only while nobody else has joined (`participants` holds the JOINED rows).
  const hasOtherJoined = participants.some((participant) => participant.userId !== currentUserId);
  const joinedIds = useMemo(() => new Set(participants.map((participant) => participant.userId)), [participants]);
  const playersHeading =
    session === undefined
      ? ''
      : t('detail.players.heading', {
          value:
            session.capacity === UNCAPPED_CAPACITY || session.groupId !== null
              ? session.participantCount
              : `${session.participantCount}/${session.capacity}`,
        });
  // CLIENT-SESSION-37: the system cancelled it (SESSION-24): no canceller, a cancel time.
  const isAutoCancelled =
    session !== undefined && session.cancelledBy === null && session.cancelledAt !== null;

  // CLIENT-GL-50 part 3: the host's "Waiting for approval" block lives inside the Players section (under its header
  // when collapsed, above the capacity meter when open); still its own collapsible block, open by default.
  // `canJoinOrLeave` also gates approve/reject, not just non-empty: the backend rejects both once the session is
  // CANCELLED (same reason cancelSession itself is blocked on COMPLETED/CANCELLED), so it stays hidden rather than
  // showing buttons that would only ever 400.
  const composerFocus = useRef<{ focus: () => void }>(null);
  // Closing over an unsent comment or reply asks first (owner, 2026-11-16).
  const drafts = useDraftRegistry();
  const closeGuard = useCloseWithDraftGuard(drafts.hasDraft, () => {
    setRejectingUserId(null);
    setRejectReason('');
    onClose();
  });
  const approvalQueue =
    canJoinOrLeave && requestedParticipants.length > 0 ? (
      <section aria-label={t('detail.approval.label')} className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setIsApprovalCollapsed((collapsed) => !collapsed)}
                      aria-expanded={!isApprovalCollapsed}
                      className="flex w-full cursor-pointer items-center gap-1.5 rounded text-2sm font-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                    >
                      <IconClock className="size-4 shrink-0" aria-hidden="true" />
                      {t('detail.approval.heading', { n: requestedParticipants.length })}
                      <IconChevronDown
                        className={cn(
                          'ml-auto size-4 shrink-0 text-text-muted transition-transform',
                          !isApprovalCollapsed && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {isRequestedParticipantsLoading && (
                      <p className="text-2xs text-text-muted">{t('common.loading')}</p>
                    )}
                    {isRequestedParticipantsError && (
                      <p role="alert" className="text-2xs text-text-danger">
                        {t('detail.approval.error')}
                      </p>
                    )}
                    {!isApprovalCollapsed &&
                      !isRequestedParticipantsLoading &&
                      !isRequestedParticipantsError && (
                        <div className="border-amber-800/30 bg-amber-50 divide-amber-800/20 flex flex-col gap-2.5 divide-y rounded-xl border-hairline p-2.5">
                          {requestedParticipants.map((participant) => (
                            <div
                              key={participant.id}
                              className="flex flex-col gap-1.5 pt-2.5 first:pt-0"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <Avatar className="size-6 shrink-0">
                                    {participant.userAvatarUrl !== null && (
                                      <AvatarImage src={participant.userAvatarUrl} alt="" />
                                    )}
                                    <AvatarFallback className="text-2xs">
                                      {initialsFor(participant.userFullName)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <span className="truncate text-2sm text-text-primary">
                                    <UserName userId={participant.userId} name={participant.userFullName} />
                                  </span>
                                </div>
                                <div className="flex shrink-0 gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isRejectingParticipant}
                                    onClick={() => {
                                      setRejectingUserId(participant.userId);
                                      setRejectReason('');
                                    }}
                                  >
                                    {t('detail.approval.reject')}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    disabled={isApprovingParticipant}
                                    onClick={() => onApproveParticipant(participant.userId)}
                                  >
                                    {t('detail.approval.approve')}
                                  </Button>
                                </div>
                              </div>
                              {rejectingUserId === participant.userId && (
                                <div className="border-hairline flex flex-col gap-2 rounded-lg border-border bg-surface-2 p-2.5">
                                  <Input
                                    value={rejectReason}
                                    onChange={(event) => setRejectReason(event.target.value)}
                                    placeholder={t('detail.approval.reasonPlaceholder')}
                                    aria-label={t('detail.approval.reasonLabel', {
                                      name: participant.userFullName,
                                    })}
                                  />
                                  <div className="flex gap-2">
                                    <Button
                                      type="button"
                                      variant="primary"
                                      size="sm"
                                      disabled={isRejectingParticipant}
                                      onClick={() => {
                                        onRejectParticipant(
                                          participant.userId,
                                          rejectReason.trim(),
                                        );
                                        setRejectingUserId(null);
                                      }}
                                    >
                                      {isRejectingParticipant
                                        ? t('detail.approval.rejecting')
                                        : t('detail.approval.confirmReject')}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={isRejectingParticipant}
                                      onClick={() => setRejectingUserId(null)}
                                    >
                                      {t('detail.approval.neverMind')}
                                    </Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                  </section>
    ) : null;

  // CLIENT-GL-50 part 3: in the tag list of a thread the session's host says so; the chip and the text keep the name.
  const hostId = session?.createdBy;
  const hostLabel = t('detail.qualifier.host');
  const tagSource = useMemo<MentionSource | undefined>(
    () =>
      mentionSource === undefined || hostId === undefined
        ? mentionSource
        : {
            ...mentionSource,
            options: mentionSource.options.map((option) =>
              option.id === hostId ? { ...option, label: `${option.name} ${hostLabel}` } : option,
            ),
          },
    [mentionSource, hostId, hostLabel],
  );

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) closeGuard.requestClose();
        }}
      >
        <DialogContent
          fixedHeight
          fixedHeightVh={80}
          className="max-w-[35rem] md:max-w-[38.5rem] min-[1281px]:max-w-[35rem]"
          data-unsent-scope="session-modal"
          // The caret goes to the comment box, not to the first button (owner, 2026-11-16).
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            composerFocus.current?.focus();
          }}
        >
          <div className="border-hairline-b flex flex-col gap-[9px] border-border px-4 py-3">
            <div className="grid w-full grid-cols-[1fr_minmax(0,auto)_1fr] items-start gap-2">
              <span aria-hidden="true" />
              <div className="flex min-w-0 items-center justify-center gap-1.5">
                {sport !== undefined && (
                  <span
                    role="img"
                    aria-label={sport.label}
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full',
                      getRampBadgeClasses(sport.colorRamp),
                    )}
                  >
                    <SportIcon iconUrl={sport.iconUrl} className="size-3" />
                  </span>
                )}
                <DialogTitle className="min-w-0 truncate text-sm font-semibold text-text-primary">
                  {title}
                </DialogTitle>
              </div>
              <DialogClose aria-label={t('common.close')} className="justify-self-end" />
            </div>
            {/* CLIENT-SESSION-79: the status line and the location line touch (no gap between them). */}
            {session !== undefined && (
              <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-x-1.5 text-2sm">
                <span
                  className={cn(
                    'size-1.5 shrink-0 rounded-full bg-current',
                    SESSION_STATUS_CLASSES[session.status],
                  )}
                  aria-hidden="true"
                />
                <span
                  className={cn('font-medium uppercase', SESSION_STATUS_CLASSES[session.status])}
                >
                  {getSessionStatusLabel(session.status)}
                </span>
                <span className="text-text-muted">
                  {' '}
                  · {formatSessionHeaderDateTime(session.scheduledStart, session.scheduledEndAt)}
                </span>
                {session.status === 'SCHEDULED' && (
                  // CLIENT-GL-51: on the same line as the status and the times, not under them.
                  <>
                    <span className="text-text-muted">{' '}·{' '}</span>
                    <span className="tabular-nums text-text-secondary" data-testid="session-countdown">
                    {(() => {
                      const span = formatCountdownSpan(session.scheduledStart, now);
                      return span === null ? t('detail.starting') : t('detail.startsIn', { span });
                    })()}
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 text-2sm text-text-secondary" data-testid="session-header-location">
                <IconMapPin className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                <span title={session.location?.address ?? undefined}>
                  {session.location?.name ?? t('detail.locationPending')}
                </span>
                {session.location != null &&
                  session.location.latitude != null &&
                  session.location.longitude != null && (
                    <a
                      href={directionsUrl(session.location.latitude, session.location.longitude)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-2sm font-medium text-text-accent hover:underline"
                    >
                      {t('detail.getDirections')}
                    </a>
                  )}
              </div>
              </div>
            )}
          </div>

          <div data-thread-scroll className="flex flex-1 flex-col gap-1 overflow-y-auto px-1 py-1">
            {isLoading && <p className="text-2sm text-text-muted">{t('common.loading')}</p>}
            {isError && loadCategory === 'NOT_FOUND' && (
              <ResourceUnavailable
                variant="unavailable"
                onAction={onClose}
                actionLabel={t('common.close')}
              />
            )}
            {isError && loadCategory === 'FORBIDDEN' && (
              <ResourceUnavailable
                variant="forbidden"
                onAction={onClose}
                actionLabel={t('common.close')}
              />
            )}
            {isError && loadCategory !== 'NOT_FOUND' && loadCategory !== 'FORBIDDEN' && (
              <p role="alert" className="text-2sm text-text-danger">
                {t('detail.error')}
              </p>
            )}

            {session !== undefined && (
              <>
                {session.status === 'CANCELLED' && (
                  <div className="border-hairline rounded-lg border-border bg-surface-1 p-2.5 text-2sm text-text-secondary">
                    <div>
                      {isAutoCancelled && session.cancelledAt !== null
                        ? t('detail.autoCancelledOn', {
                            time: formatStartTime(session.cancelledAt),
                          })
                        : session.cancelledAt !== null
                          ? t('detail.cancelledByOn', {
                              name: session.cancelledByFullName ?? t('detail.unknownUser'),
                              time: formatStartTime(session.cancelledAt),
                            })
                          : t('detail.cancelledBy', {
                              name: session.cancelledByFullName ?? t('detail.unknownUser'),
                            })}
                    </div>
                    {/* An auto-cancel's stored reason is the server's English sentence: show client copy instead. */}
                    {isAutoCancelled ? (
                      <div className="mt-1 text-2xs text-text-muted">
                        {t('detail.reason', { reason: t('detail.autoCancelledReason') })}
                      </div>
                    ) : (
                      session.cancelReason !== null &&
                      session.cancelReason !== '' && (
                        <div className="mt-1 text-2xs text-text-muted">
                          {t('detail.reason', { reason: session.cancelReason })}
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* CLIENT-SESSION-34: a viewer of a PREPARING session sees the warning. The host already knows
                  it is theirs to prepare, so (CLIENT-SESSION-37) they get only what is still missing. */}
                {session.status === 'PREPARING' && (!canManage || missing.length > 0) && (
                  <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-2xs leading-relaxed text-amber-800">
                    {!canManage && (
                      <p>
                        <strong>{t('detail.preparingBanner.lead')}</strong>{' '}
                        {t('detail.preparingBanner.body')}
                      </p>
                    )}
                    {canManage && (
                      <p>
                        <strong>{t('detail.stillMissing')}</strong>{' '}
                        {missing.map((field) => t(`form.missingItem.${field}`)).join(', ')}
                      </p>
                    )}
                  </div>
                )}

                <SessionDetailSections
                  i18nOverridePrefix={i18nOverridePrefix}
                  session={session}
                  canEdit={canManage && session.status === 'PREPARING'}
                  onUpdateSession={onUpdateSession}
                  isSaving={isUpdatingSession}
                  saveError={
                    isUpdateSessionError ? (updateSessionErrorText ?? t('detail.saveError')) : null
                  }
                  selectedLocation={selectedCompletionLocation}
                  onOpenLocationPicker={onOpenCompletionLocationPicker}
                  locationPicker={completionLocationPicker}
                  favorites={completionFavorites}
                  onClearLocation={onClearCompletionLocation}
                  sessionAttributeSchema={sessionAttributeSchema}
                  refBaseSchema={refBaseSchema}
                  refChoiceSource={refChoiceSource}
                  informationOpenByDefault={session.callerParticipation?.status !== 'JOINED'}
                />

                {/* CLIENT-SESSION-37: read-only mode — Players is a collapsed section like Session information. */}
                {readOnly ? (
                  <section aria-label={t('detail.players.label')}>
                    <SessionFormSection
                      i18nOverridePrefix={i18nOverridePrefix}
                      title={playersHeading}
                      open={isPlayersOpen}
                      onOpenChange={setIsPlayersOpen}
                      scrollIntoViewOnOpen
                      pinned={approvalQueue ?? undefined}
                      actions={shareButton}
                      // Collapsed: the avatars sit in the header itself, no "Players:" label under it (owner, 2026-11-13).
                      collapsedHeader={
                        !isParticipantsLoading && !isParticipantsError ? (
                          <PlayersAvatarStack participants={participants} />
                        ) : undefined
                      }
                      summary={
                        isParticipantsLoading || isParticipantsError ? (
                          <PlayersStatus
                            isLoading={isParticipantsLoading}
                            isError={isParticipantsError}
                            loadingText={t('common.loading')}
                            errorText={t('detail.players.error')}
                          />
                        ) : undefined
                      }
                    >
                      <PlayersMeter session={session} rampColor={sport?.colorRamp} />
                      <PlayersStatus
                        isLoading={isParticipantsLoading}
                        isError={isParticipantsError}
                        loadingText={t('common.loading')}
                        errorText={t('detail.players.error')}
                      />
                      {!isParticipantsLoading && !isParticipantsError && (
                        <PlayersRoster
                          participants={participants}
                          session={session}
                          currentUserId={currentUserId}
                          t={t}
                        />
                      )}
                    </SessionFormSection>
                  </section>
                ) : (
                  <section aria-label={t('detail.players.label')} className="flex flex-col gap-2">
                    {/* The header is a row: the toggle, the Share button (CLIENT-SESSION-49) and the chevron, the buttons left of
                        the chevron like every section. The toggle's ::after stretches over the whole row so a click anywhere on it
                        (the chevron included) still toggles; the Share button sits above it (`relative z-10`). */}
                    <div className="relative flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsPlayersCollapsed((collapsed) => !collapsed)}
                        aria-expanded={!isPlayersCollapsed}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded text-2sm font-medium text-text-primary after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                      >
                        <IconUsers className="size-4 shrink-0" aria-hidden="true" />
                        {t('detail.players.heading', {
                          value:
                            session.capacity === UNCAPPED_CAPACITY || session.groupId !== null
                              ? session.participantCount
                              : `${session.participantCount}/${session.capacity}`,
                        })}
                        {/* Collapsed: the avatars sit in the header, left of the buttons and the chevron. */}
                        {isPlayersCollapsed && !isParticipantsLoading && !isParticipantsError && (
                          <span className="ml-auto">
                            <PlayersAvatarStack participants={participants} />
                          </span>
                        )}
                      </button>
                      {shareButton}
                      <IconChevronDown
                        className={cn('size-4 shrink-0 text-text-muted transition-transform', !isPlayersCollapsed && 'rotate-180')}
                        aria-hidden="true"
                      />
                    </div>

                    {approvalQueue}
                    <PlayersMeter session={session} rampColor={sport?.colorRamp} />
                    <PlayersStatus
                      isLoading={isParticipantsLoading}
                      isError={isParticipantsError}
                      loadingText={t('common.loading')}
                      errorText={t('detail.players.error')}
                    />
                    {!isParticipantsLoading && !isParticipantsError && !isPlayersCollapsed && (
                      <PlayersRoster
                        participants={participants}
                        session={session}
                        currentUserId={currentUserId}
                        t={t}
                      />
                    )}
                  </section>
                )}

                {/* CLIENT-GL-38: the Result section: ONGOING/COMPLETED sessions whose sport has a record schema. */}
                {result !== undefined && result.access.visible && result.schema !== null && (
                  <SessionResultSection
                    i18nOverridePrefix={i18nOverridePrefix}
                    schema={result.schema}
                    records={result.records}
                    isLoading={result.isLoading}
                    isError={result.isError}
                    names={result.names}
                    locale={result.locale}
                    canEdit={result.access.canEdit}
                    canRank={result.access.canRank}
                    canConfirm={result.access.canConfirm}
                    windowClosed={result.access.windowClosed}
                    currentUserId={currentUserId}
                    playerIds={result.playerIds}
                    sessionId={session.id}
                    rankingEnabled={result.rankingEnabled}
                    hideScoreboard={session.status === 'SCHEDULED'}
                    recordedPlayersOnlyWhenCollapsed={session.status === 'ONGOING'}
                    onUpdate={() => setIsResultDialogOpen(true)}
                  />
                )}

                <div className="flex items-center gap-2 self-end">
                  <span className="text-2xs text-text-muted">
                    {t('detail.createdBy', { name: session.createdByFullName })}
                  </span>
                  {(!isCommentsForbidden || gate.isAnonymous) && (
                    <button
                      type="button"
                      aria-pressed={session.isLikedByCurrentUser}
                      aria-label={
                        session.isLikedByCurrentUser ? t('detail.unlike') : t('detail.like')
                      }
                      onClick={onToggleLike}
                      disabled={isTogglingLike}
                      className={cn(
                        'flex w-fit cursor-pointer items-center gap-1 rounded p-0.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default',
                        session.isLikedByCurrentUser ? 'text-text-danger' : 'text-text-secondary',
                      )}
                    >
                      {session.isLikedByCurrentUser ? (
                        <IconHeartFilled className="size-4" aria-hidden="true" />
                      ) : (
                        <IconHeart className="size-4" aria-hidden="true" />
                      )}
                      {session.likeCount}
                    </button>
                  )}
                </div>

                <SessionCommentSection
                  currentUserId={currentUserId}
                  currentUser={currentUser}
                  onAddComment={onAddComment}
                  comments={comments}
                  isLoading={isCommentsLoading}
                  isError={isCommentsError}
                  isForbidden={isCommentsForbidden}
                  hasMore={hasMoreComments}
                  isFetchingMore={isFetchingMoreComments}
                  onFetchMore={onFetchMoreComments}
                  onAddReply={onAddCommentReply}
                  isPosting={isPostingComment}
                  onDeleteComment={onDeleteComment}
                  onToggleCommentLike={onToggleCommentLike}
                  mentionSource={tagSource}
                  composerFocusRef={composerFocus}
                  onDraftChange={drafts.report}
                  commands={recordCommands}
                  notices={recordCommands?.notices}
                />
                {gate.isAnonymous && <EmptyHint>{tShare('signInToSee')}</EmptyHint>}
              </>
            )}
          </div>

          {session !== undefined && (
            <div className="border-hairline-t flex flex-col gap-2 border-border px-4 py-3">
              {isCancelError && (
                <p role="alert" className="text-2sm text-text-danger">
                  {cancelErrorText ?? t('detail.cancelSessionError')}
                </p>
              )}
              {isJoinError && (
                <p role="alert" className="text-2sm text-text-danger">
                  {t('detail.actionError')}
                </p>
              )}
              {isLeaveError && (
                <p role="alert" className="text-2sm text-text-danger">
                  {t('detail.actionError')}
                </p>
              )}

              {/* Every button of the footer is on one row (owner, 2026-12-02): the season area on the left, the session's own actions on the right;
                  the row wraps only when the dialog is too narrow for it. */}
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                {/* CLIENT-SESSION-67: the season this group session is in (or can be added to), left-aligned; nothing for a standalone session. */}
                {session.groupId !== null && seasonArea !== undefined && seasonArea !== null ? (
                  <div className="flex min-w-0 justify-start">
                    <SessionSeasonArea data={seasonArea} />
                  </div>
                ) : (
                  <span aria-hidden="true" />
                )}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {/* CLIENT-SESSION-34: the host's way out of PREPARING (SESSION-46 has no automatic flip). */}
                  {canManage && session.status === 'PREPARING' && (
                    <>
                      <span className="text-2xs text-text-muted">{t('detail.markScheduledHint')}</span>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={missing.length > 0}
                        onClick={() => onScheduleConfirmOpenChange(true)}
                      >
                        {t('detail.markScheduled')}
                      </Button>
                    </>
                  )}
                  {/* CLIENT-GROUP-SESSION-1: the host, or the group's owner or admin, can cancel a group session that has not ended.
                      CLIENT-SESSION-87: the host of a standalone one, before it starts and while nobody else has joined. */}
                  {canManage &&
                    (session.groupId !== null
                      ? CANCELLABLE_STATUSES.has(session.status)
                      : STANDALONE_CANCELLABLE_STATUSES.has(session.status) && !hasOtherJoined) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isCancelling}
                      onClick={() => setConfirming('cancelSession')}
                      className="border-text-danger text-text-danger hover:bg-bg-accent"
                    >
                      {t('detail.cancelSession')}
                    </Button>
                  )}
                  {participationAction !== null && !isLeaveHiddenForCreator && (
                    <>
                      {participationAction.kind === 'CANCEL' && (
                        // CLIENT-SESSION-30: REQUESTED → the one action is Cancel; say why it's still pending.
                        <p className="self-center text-2xs text-text-muted">
                          {t('detail.waitingForHost')}
                        </p>
                      )}
                      {participationAction.kind === 'JOIN' && (
                        // How a join is decided ("Auto approval" / "Need host approval"), shown only to someone who can
                        // still join: it moved here from the creator line (owner, 2026-11-20).
                        <p className="self-center text-2xs text-text-muted">
                          {session.autoApprove
                            ? i18next.t('enums:sessionApproval.auto')
                            : i18next.t('enums:sessionApproval.hostApproval')}
                        </p>
                      )}
                      {participationAction.kind === 'LEAVE' && (
                        // SESSION-65: why the button will go away, while it is still there.
                        <p className="self-center text-2xs text-text-muted">
                          {t('detail.leaveHint', { minutes: LEAVE_CUTOFF_MINUTES })}
                        </p>
                      )}
                      {participationAction.kind === 'ACCEPT' && (
                        <Button variant="outline" disabled={isJoining || isLeaving} onClick={onLeave}>
                          <ActionButtonContent
                            Icon={IconX}
                            isPending={isLeaving}
                            pendingLabel={t('detail.pending.DECLINE')}
                            idleLabel={t('detail.decline')}
                          />
                        </Button>
                      )}
                      <Button
                        variant={isAcceptOrJoin ? 'primary' : 'outline'}
                        disabled={isJoining || isLeaving}
                        onClick={
                          isAcceptOrJoin
                            ? onJoin
                            : () => setConfirming(participationAction.kind === 'CANCEL' ? 'cancel' : 'leave')
                        }
                      >
                        <ActionButtonContent
                          Icon={PARTICIPATION_ACTION_ICON[participationAction.kind]}
                          isPending={isAcceptOrJoin ? isJoining : isLeaving}
                          pendingLabel={t(`detail.pending.${participationAction.kind}`)}
                          idleLabel={participationAction.label}
                        />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {session !== undefined && (
        <>
          <ConfirmLeaveDialog
            i18nOverridePrefix={i18nOverridePrefix}
            isOpen={confirming === 'leave'}
            scheduledStart={session.scheduledStart}
            onStay={() => setConfirming(null)}
            onConfirm={() => {
              setConfirming(null);
              onLeave();
            }}
          />
          <ConfirmCancelSessionDialog
            i18nOverridePrefix={i18nOverridePrefix}
            isOpen={confirming === 'cancelSession'}
            isCancelling={isCancelling}
            onKeep={() => setConfirming(null)}
            onConfirm={(reason) => {
              setConfirming(null);
              onConfirmCancel(reason);
            }}
          />
          <ConfirmCancelRequestDialog
            i18nOverridePrefix={i18nOverridePrefix}
            isOpen={confirming === 'cancel'}
            onKeep={() => setConfirming(null)}
            onConfirm={() => {
              setConfirming(null);
              onLeave();
            }}
          />
        </>
      )}
      {canShare && (
        <ShareSessionDialog
          i18nOverridePrefix={i18nOverridePrefix}
          isOpen={share.isOpen}
          onClose={share.onClose}
          kind={share.kind}
          people={share.people}
          isPeopleLoading={share.isPeopleLoading}
          isPeopleError={share.isPeopleError}
          hasMore={share.hasMore}
          isFetchingMore={share.isFetchingMore}
          onLoadMore={share.onLoadMore}
          joinedIds={joinedIds}
          onShare={share.onShare}
          isSharing={share.isSharing}
          isShareError={share.isShareError}
        />
      )}
      <UnsavedPostConfirmDialog
        isOpen={closeGuard.isAsking}
        onStay={closeGuard.stay}
        onLeave={closeGuard.leave}
        onStayFocus={() => focusFirstUnsent('[data-unsent-scope="session-modal"]')}
        i18nOverridePrefix="sharedDialogs:unsavedComment"
      />
      {session !== undefined &&
        result !== undefined &&
        result.access.visible &&
        result.schema !== null && (
          <SessionResultDialog
            i18nOverridePrefix={i18nOverridePrefix}
            isOpen={isResultDialogOpen}
            onClose={() => setIsResultDialogOpen(false)}
            sessionId={session.id}
            schema={result.schema}
            records={result.records ?? []}
            playerIds={result.playerIds}
            pickerIds={result.pickerIds}
            canRank={result.access.visible && result.access.canRank}
            names={result.names}
            locale={result.locale}
            currentUserId={currentUserId}
            rankedOnly={result.access.visible && result.access.rankedOnly === true}
            rankingEnabled={result.rankingEnabled}
          />
        )}
      {session !== undefined && (
        <SessionReadinessDialog
          i18nOverridePrefix={i18nOverridePrefix}
          isOpen={isScheduleConfirmOpen}
          missing={missing}
          onBack={() => onScheduleConfirmOpenChange(false)}
          onConfirm={onSchedule}
          isSubmitting={isScheduling}
          errorText={isScheduleError ? (scheduleErrorText ?? t('detail.scheduleError')) : undefined}
        />
      )}
    </>
  );
}
