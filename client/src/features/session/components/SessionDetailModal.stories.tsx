import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import type { Comment } from '@/features/feed/types';
import type { LocationPickerProps } from '@/features/location/components/LocationPicker';
import type { Location } from '@/shared/types/location';
import type { Session, SessionParticipant } from '@/shared/types/session';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { SessionDetailModal } from './SessionDetailModal';

// Inert stub — SessionPreparingCompletion's own stories cover LocationPicker's real states;
// this modal's stories only need it to render without crashing on a `PREPARING` fixture.
const inertLocationPicker: LocationPickerProps = {
  isOpen: false,
  onClose: () => {},
  mode: 'search',
  onSwitchToCreate: () => {},
  onSwitchToSearch: () => {},
  inputValue: '',
  onInputChange: () => {},
  onSearch: () => {},
  results: [],
  isSearching: false,
  isSearchError: false,
  onSelectResult: () => {},
  favoriteLocationIds: new Set(),
  onToggleFavorite: () => {},
  isTogglingFavorite: false,
  onOpenGoogleMaps: () => {},
  mapsUrlInput: '',
  onMapsUrlChange: () => {},
  onResolveUrl: () => {},
  isResolving: false,
  isResolveError: false,
  resolvedNoCoordinates: false,
  coordinates: null,
  mapSeed: 0,
  onMovePin: () => {},
  name: '',
  onNameChange: () => {},
  address: '',
  onAddressChange: () => {},
  canSave: false,
  onSave: () => {},
  isSaving: false,
  isSaveError: false,
};

const location: Location = {
  id: 1,
  sportId: 6,
  sportName: 'Basketball',
  name: 'Riverside Courts',
  address: '12 River Rd',
  latitude: 21.0285,
  longitude: 105.8542,
  sourceMapsUrl: null,
  claimedByVendorId: null,
  createdBy: 'user-1',
  createdAt: '2026-06-01T10:00:00Z',
  updatedAt: '2026-06-01T10:00:00Z',
};

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 1,
    groupId: null,
    sessionType: 'STANDALONE',
    createdBy: 'user-1',
    createdByFullName: 'Jordan Lee',
    sportId: 6,
    sportName: 'Basketball',
    title: 'Sunday pickup run',
    description: 'Casual 5v5, all levels welcome.',
    location,
    locationNote: 'Court 3',
    scheduledStart: '2026-08-01T19:00:00',
    scheduledEndAt: '2026-08-01T20:30:00',
    status: 'SCHEDULED',
    cancelReason: null,
    cancelledBy: null,
    cancelledByFullName: null,
    cancelledAt: null,
    participantCount: 2,
    capacity: 10,
    feeType: 'FREE',
    feeAmountVnd: null,
    initialSlot: 0,
    maleSlots: null,
    femaleSlots: null,
    gameMood: 5,
    feeNote: null,
    autoApprove: false,
    isPublic: true,
    likeCount: 2,
    isLikedByCurrentUser: false,
    callerParticipation: null,
    createdAt: '2026-07-01T10:00:00Z',
    updatedAt: '2026-07-01T10:00:00Z',
    ...overrides,
  };
}

function makeCallerParticipation(status: SessionParticipant['status']): SessionParticipant {
  return {
    id: 99,
    sessionId: 1,
    userId: 'user-3',
    userFullName: '',
    userAvatarUrl: null,
    status,
    rejectReason: null,
    createdAt: '2026-07-01T10:00:00Z',
  };
}

const participants: SessionParticipant[] = [
  {
    id: 1,
    sessionId: 1,
    userId: 'user-1',
    userFullName: 'Jordan Lee',
    userAvatarUrl: null,
    status: 'JOINED',
    rejectReason: null,
    createdAt: '2026-07-01T10:00:00Z',
  },
  {
    id: 2,
    sessionId: 1,
    userId: 'user-2',
    userFullName: 'Priya Shah',
    userAvatarUrl: null,
    status: 'JOINED',
    rejectReason: null,
    createdAt: '2026-07-02T10:00:00Z',
  },
];

const requestedParticipants: SessionParticipant[] = [
  {
    id: 3,
    sessionId: 1,
    userId: 'user-4',
    userFullName: 'Alex Chen',
    userAvatarUrl: null,
    status: 'REQUESTED',
    rejectReason: null,
    createdAt: '2026-07-03T10:00:00Z',
  },
];

// Storybook doesn't run Vitest's global `sportCatalogStore` seed (src/test/setup.ts) — the sport
// chip in the header just renders nothing if `sportKeyForId` can't resolve. Sport shown in the
// stories below matches the `sportId: 6` fixtures (Basketball), same convention as the rest of
// this file's pre-SPORT-3 fixture keys (see SPORT-3's own notes on why this stayed unmigrated).
const sportsByKey: Record<SportKey, SportProfile> = {
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
};

// CLIENT-SESSION-49: the Share button's slice. Every story of a standalone session shows the button (any status, any
// participation); CLIENT-GROUP-SESSION-3: a group session shows it too (a member shares it with the group's members).
const shareFriends = [
  { id: 'f-1', fullName: 'Alice Nguyen', avatarUrl: null },
  { id: 'user-2', fullName: 'Priya Shah', avatarUrl: null },
  { id: 'f-3', fullName: 'Chi Pham', avatarUrl: null },
];

const share = {
  isOpen: false,
  onOpen: () => {},
  onClose: () => {},
  kind: 'friends' as const,
  people: shareFriends,
  isPeopleLoading: false,
  isPeopleError: false,
  hasMore: false,
  isFetchingMore: false,
  onLoadMore: () => {},
  onShare: (_userIds: string[], onDone: () => void) => onDone(),
  isSharing: false,
  isShareError: false,
};

const meta = {
  title: 'Session/SessionDetailModal',
  component: SessionDetailModal,
  args: {
    isOpen: true,
    onClose: () => {},
    session: makeSession(),
    sportsByKey,
    isLoading: false,
    isError: false,
    participants,
    isParticipantsLoading: false,
    isParticipantsError: false,
    currentUserId: 'user-3',
    canManage: false,
    selectedCompletionLocation: null,
    onOpenCompletionLocationPicker: () => {},
    completionLocationPicker: inertLocationPicker,
  completionFavorites: { locations: [], isLoading: false, onSelect: () => {} },
    onClearCompletionLocation: () => {},
    refChoiceSource: null,
    onUpdateSession: () => {},
    isUpdatingSession: false,
    isUpdateSessionError: false,
    isScheduleConfirmOpen: false,
    onScheduleConfirmOpenChange: () => {},
    onSchedule: () => {},
    isScheduling: false,
    isScheduleError: false,
    onJoin: () => {},
    isJoining: false,
    isJoinError: false,
    onLeave: () => {},
    isLeaving: false,
    isLeaveError: false,
    onConfirmCancel: () => {},
    isCancelling: false,
    isCancelError: false,
    requestedParticipants: [],
    isRequestedParticipantsLoading: false,
    isRequestedParticipantsError: false,
    onApproveParticipant: () => {},
    isApprovingParticipant: false,
    onRejectParticipant: () => {},
    isRejectingParticipant: false,
    onToggleLike: () => {},
    isTogglingLike: false,
    currentUser: { fullName: 'Jordan Lee', avatarUrl: null },
    comments: [],
    isCommentsLoading: false,
    isCommentsError: false,
    isCommentsForbidden: false,
    hasMoreComments: false,
    isFetchingMoreComments: false,
    onFetchMoreComments: () => {},
    onAddComment: () => {},
    onAddCommentReply: () => {},
    isPostingComment: false,
    onDeleteComment: () => {},
    onToggleCommentLike: () => {},
    share,
  },
} satisfies Meta<typeof SessionDetailModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotJoinedYet: Story = {};

/** CLIENT-GL-51: a start a few days out, so the header counts down and the Leave button, with its hint, is still there. */
const startsIn = (ms: number) => new Date(Date.now() + ms).toISOString();

export const AlreadyJoined: Story = {
  args: {
    session: makeSession({
      scheduledStart: startsIn(2 * 86_400_000 + 3 * 3_600_000),
      callerParticipation: makeCallerParticipation('JOINED'),
    }),
  },
};

/** CLIENT-GL-51 / SESSION-65: within 15 minutes of the start the Leave button and its hint are gone. */
export const TooLateToLeave: Story = {
  args: {
    session: makeSession({
      scheduledStart: startsIn(10 * 60_000),
      callerParticipation: makeCallerParticipation('JOINED'),
    }),
  },
};

export const InvitedPendingAcceptDecline: Story = {
  args: { session: makeSession({ callerParticipation: makeCallerParticipation('INVITED') }) },
};

export const RequestedPendingApproval: Story = {
  args: {
    session: makeSession({
      scheduledStart: startsIn(3_600_000),
      callerParticipation: makeCallerParticipation('REQUESTED'),
    }),
  },
};

/** CLIENT-SESSION-30: header shows "start – end" in 24h, and the creator line leads with "Auto approval." */
export const AutoApprovalWithEndTime: Story = {
  args: { session: makeSession({ autoApprove: true, scheduledEndAt: '2026-08-01T21:00:00' }) },
};

/** CLIENT-SESSION-30: an overnight session shows the end weekday/date too. */
export const EndsNextDay: Story = {
  args: { session: makeSession({ scheduledEndAt: '2026-08-02T01:00:00' }) },
};

export const Loading: Story = {
  args: { session: undefined, isLoading: true, participants: [] },
};

export const LoadError: Story = {
  args: { session: undefined, isError: true, participants: [] },
};

/** CLIENT-SESSION-52: a private standalone session: no Share button (a shared friend could not open it). */
export const PrivateSession: Story = {
  args: { session: makeSession({ isPublic: false }) },
};

/** CLIENT-SESSION-52: the host's Who editor of a PREPARING session, with the visibility switch off and its warning. */
export const PreparingWhoEditPrivate: Story = {
  args: { canManage: true, session: makeSession({ status: 'PREPARING', location: null, feeType: null, isPublic: false }) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click((await body.findAllByRole('button', { name: 'Edit' }))[3]);
  },
};

export const GroupLinked: Story = {
  args: { session: makeSession({ groupId: 5, sessionType: 'GROUP_RECURRING' }) },
};

/** CLIENT-GROUP-SESSION-1: the host (or a group owner or admin) of a group session that has not ended gets "Cancel session". */
export const GroupSessionHostCanCancel: Story = {
  args: { canManage: true, session: makeSession({ groupId: 5, sessionType: 'GROUP_RECURRING', isPublic: false }) },
};

/** CLIENT-GROUP-SESSION-1: the confirmation, with the optional reason. */
export const GroupSessionCancelConfirm: Story = {
  args: { canManage: true, session: makeSession({ groupId: 5, sessionType: 'GROUP_RECURRING', isPublic: false }) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: 'Cancel session' }));
  },
};

export const Ongoing: Story = {
  args: { session: makeSession({ status: 'ONGOING' }) },
};

export const Completed: Story = {
  args: { session: makeSession({ status: 'COMPLETED' }) },
};

/** CLIENT-SESSION-34: the host's view — banner, "Still missing", amber chips, Edit in each section header, a disabled "Mark it scheduled". */
export const PreparingMissingBoth: Story = {
  args: {
    canManage: true,
    session: makeSession({ status: 'PREPARING', location: null, feeType: null, scheduledEndAt: null }),
  },
};

/** CLIENT-SESSION-34: nothing missing — "Mark it scheduled" is enabled. */
export const PreparingReadyToSchedule: Story = {
  args: {
    canManage: true,
    session: makeSession({ status: 'PREPARING', scheduledEndAt: '2026-08-01T20:30:00' }),
  },
};

/** CLIENT-SESSION-34: the "Are you ready?" confirmation (complete variant), as opened by the button or by the last save. */
export const ScheduleConfirmation: Story = {
  args: {
    canManage: true,
    isScheduleConfirmOpen: true,
    session: makeSession({ status: 'PREPARING', scheduledEndAt: '2026-08-01T20:30:00' }),
  },
};

/** CLIENT-SESSION-34: a SCHEDULED session with a gender split, a competitive mood and a fee note. */
export const WithSlotsMoodAndFeeNote: Story = {
  args: {
    session: makeSession({
      capacity: 9,
      initialSlot: 0,
      maleSlots: 4,
      femaleSlots: 4,
      gameMood: 9,
      feeType: 'FIXED',
      feeAmountVnd: 120000,
      feeNote: 'Cash at the door, includes shuttlecocks',
    }),
  },
};

export const PreparingMissingLocationOnly: Story = {
  args: {
    canManage: true,
    session: makeSession({ status: 'PREPARING', location: null }),
  },
};

export const PreparingNotManager: Story = {
  args: { session: makeSession({ status: 'PREPARING', location: null, feeType: null }) },
};

/** CLIENT-SESSION-37: read-only mode with both sections opened (Information, then Players). */
export const ReadOnlyExpanded: Story = {
  args: { session: makeSession({ capacity: 10, scheduledEndAt: '2026-08-01T20:30:00' }) },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: /^Information/ }));
    await userEvent.click(await body.findByRole('button', { name: /^Players/ }));
  },
};

/** CLIENT-SESSION-37: the system cancelled a never-scheduled session: "Auto-cancelled on <time>". */
export const AutoCancelled: Story = {
  args: {
    session: makeSession({
      status: 'CANCELLED',
      cancelledBy: null,
      cancelledByFullName: null,
      cancelledAt: '2026-07-15T09:00:00Z',
      cancelReason: 'Auto-cancelled — session setup was not completed before it started.',
    }),
  },
};

export const Cancelled: Story = {
  args: {
    session: makeSession({
      status: 'CANCELLED',
      cancelledBy: 'user-1',
      cancelledByFullName: 'Jordan Lee',
      cancelledAt: '2026-07-15T09:00:00Z',
      cancelReason: 'Court unavailable due to maintenance.',
    }),
  },
};

export const JoinError: Story = {
  args: { isJoinError: true },
};

export const NoTitleFallback: Story = {
  args: { session: makeSession({ title: null }) },
};

export const SplitCostFee: Story = {
  args: { session: makeSession({ feeType: 'SPLIT' }) },
};

export const FixedFee: Story = {
  args: { session: makeSession({ feeType: 'FIXED', feeAmountVnd: 50000 }) },
};

export const UncappedCapacity: Story = {
  args: { session: makeSession({ capacity: 9999 }) },
};

export const Liked: Story = {
  args: { session: makeSession({ likeCount: 3, isLikedByCurrentUser: true }) },
};

/** CLIENT-SESSION-4: only renders for a canManage caller with at least one REQUESTED row. */
export const ApprovalQueue: Story = {
  args: { canManage: true, requestedParticipants },
};

const discussionComment: Comment = {
  id: 1,
  postId: '1',
  commentType: 'USER',
  userId: 'user-1',
  userFullName: 'Priya Shah',
  userAvatarUrl: null,
  content: 'What time are we meeting at the courts?',
  parentCommentId: null,
  likeCount: 1,
  replyCount: 0,
  isLikedByCurrentUser: false,
  replies: [],
  createdAt: '2026-07-03T10:00:00Z',
  updatedAt: '2026-07-03T10:00:00Z',
};

/** CLIENT-SESSION-8: the inline Discussion section, populated. */
export const WithDiscussion: Story = {
  args: { comments: [discussionComment] },
};

/** CLIENT-SESSION-8: a 403 on the comments fetch hides the whole Discussion section. */
export const DiscussionForbidden: Story = {
  args: { isCommentsForbidden: true },
};

/** CLIENT-SESSION-49: the Share dialog over the modal. Priya has a JOINED row (user-2), so she is labelled "Joined". */
export const ShareDialogOpen: Story = {
  args: { share: { ...share, isOpen: true } },
};
