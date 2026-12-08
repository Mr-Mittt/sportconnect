import type { LocationPickerProps } from '@/features/location/components/LocationPicker';
import type { Comment } from '@/features/feed/types';
import type { Location } from '@/shared/types/location';
import type { SessionParticipant } from '@/shared/types/session';

const noop = () => undefined;

/** Never opens: a stranger cannot complete a session, so the picker of the `PREPARING` completion form stays closed. */
export const INERT_LOCATION_PICKER: LocationPickerProps = {
  isOpen: false,
  onClose: noop,
  mode: 'search',
  onSwitchToCreate: noop,
  onSwitchToSearch: noop,
  inputValue: '',
  onInputChange: noop,
  onSearch: noop,
  results: [],
  isSearching: false,
  isSearchError: false,
  onSelectResult: noop,
  favoriteLocationIds: new Set(),
  onToggleFavorite: noop,
  isTogglingFavorite: false,
  onOpenGoogleMaps: noop,
  mapsUrlInput: '',
  onMapsUrlChange: noop,
  onResolveUrl: noop,
  isResolving: false,
  isResolveError: false,
  resolvedNoCoordinates: false,
  coordinates: null,
  mapSeed: 0,
  onMovePin: noop,
  name: '',
  onNameChange: noop,
  address: '',
  onAddressChange: noop,
  canSave: false,
  onSave: noop,
  isSaving: false,
  isSaveError: false,
};

const NO_PARTICIPANTS: SessionParticipant[] = [];
const NO_COMMENTS: Comment[] = [];

/**
 * CLIENT-SHARE-1: every prop of `SessionDetailModal` a signed-out visitor has no data or right for: not a manager, no
 * discussion (members only, so it reads as "forbidden" and the modal says "Sign in to see"), no requests, no result. The
 * action callbacks (`onJoin`, `onLeave`, `onToggleLike`) are supplied by the page and open the login gate.
 */
export const PUBLIC_SESSION_STUBS = {
  canManage: false,
  currentUserId: '',
  currentUser: undefined,
  selectedCompletionLocation: null,
  onOpenCompletionLocationPicker: noop,
  completionLocationPicker: INERT_LOCATION_PICKER,
  completionFavorites: { locations: [] as Location[], isLoading: false, onSelect: noop },
  onClearCompletionLocation: noop,
  refChoiceSource: null,
  onUpdateSession: noop,
  isUpdatingSession: false,
  isUpdateSessionError: false,
  isScheduleConfirmOpen: false,
  onScheduleConfirmOpenChange: noop,
  onSchedule: noop,
  isScheduling: false,
  isScheduleError: false,
  isJoining: false,
  isJoinError: false,
  isLeaving: false,
  isLeaveError: false,
  onConfirmCancel: noop,
  isCancelling: false,
  isCancelError: false,
  requestedParticipants: NO_PARTICIPANTS,
  isRequestedParticipantsLoading: false,
  isRequestedParticipantsError: false,
  onApproveParticipant: noop,
  isApprovingParticipant: false,
  onRejectParticipant: noop,
  isRejectingParticipant: false,
  isTogglingLike: false,
  comments: NO_COMMENTS,
  isCommentsLoading: false,
  isCommentsError: false,
  isCommentsForbidden: true,
  hasMoreComments: false,
  isFetchingMoreComments: false,
  onFetchMoreComments: noop,
  onAddComment: noop,
  onAddCommentReply: noop,
  isPostingComment: false,
  onDeleteComment: noop,
  onToggleCommentLike: noop,
} as const;
