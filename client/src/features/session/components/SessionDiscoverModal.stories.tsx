import type { Meta, StoryObj } from '@storybook/react-vite';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { LocationPickerProps } from '@/features/location/components/LocationPicker';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { Location } from '@/shared/types/location';
import type { SessionListItem } from '../types';
import { SessionDiscoverModal } from './SessionDiscoverModal';

// Same closed/inert stub CreateSessionModal.stories.tsx uses — the picker Dialog stays closed
// (isOpen: false) in every story here, so only its shape needs to satisfy the prop type.
const locationPicker: LocationPickerProps = {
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
  favoriteLocationIds: new Set<number>(),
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

const sportsByKey: Record<SportKey, SportProfile> = {
  football: {
    key: 'football',
    label: 'Football',
    iconUrl: '/images/sports/football.png',
    colorRamp: 'teal',
  },
  basketball: {
    key: 'basketball',
    label: 'Basketball',
    iconUrl: '/images/sports/basketball.png',
    colorRamp: 'coral',
  },
  tennis: {
    key: 'tennis',
    label: 'Tennis',
    iconUrl: '/images/sports/tennis.png',
    colorRamp: 'purple',
  },
};

function makeLocation(name: string): Location {
  return {
    id: 1,
    sportId: 6,
    sportName: 'Basketball',
    name,
    address: null,
    latitude: null,
    longitude: null,
    sourceMapsUrl: null,
    claimedByVendorId: null,
    createdBy: 'user-1',
    createdAt: '2026-06-01T10:00:00Z',
    updatedAt: '2026-06-01T10:00:00Z',
  };
}

function makeSession(
  overrides: Partial<SessionListItem> & Pick<SessionListItem, 'id'>,
): SessionListItem {
  return {
    groupId: null,
    sessionType: 'STANDALONE',
    createdBy: 'user-1',
    createdByFullName: 'Jordan Lee',
    sportId: 6,
    sportName: 'Basketball',
    title: 'Weekend 5-a-side',
    description: null,
    location: makeLocation('Riverside Courts'),
    locationNote: null,
    scheduledStart: '2026-08-01T19:00:00',
    scheduledEndAt: null,
    status: 'SCHEDULED',
    cancelReason: null,
    cancelledBy: null,
    cancelledByFullName: null,
    cancelledAt: null,
    participantCount: 3,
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
    likeCount: 0,
    isLikedByCurrentUser: false,
    callerParticipation: null,
    createdAt: '2026-07-01T10:00:00Z',
    updatedAt: '2026-07-01T10:00:00Z',
    groupName: null,
    ...overrides,
  };
}

const meta = {
  title: 'Session/SessionDiscoverModal',
  component: SessionDiscoverModal,
  args: {
    isOpen: true,
    onClose: () => {},
    // Storybook doesn't run Vitest's global `sportCatalogStore` seed (src/test/setup.ts), so
    // `DiscoverModalSportSearchBox`'s dropdown resolves no options here — same known limitation
    // SessionDetailModal.stories.tsx's own sport-chip comment already documents.
    sportId: undefined,
    onSportIdChange: () => {},
    searchText: '',
    onSearchTextChange: () => {},
    isLocationFilterAvailable: true,
    selectedLocations: [],
    onToggleLocation: () => {},
    onClearLocationFilter: () => {},
    favoriteLocations: [],
    isFavoriteLocationsLoading: false,
    locationSearchText: '',
    onLocationSearchTextChange: () => {},
    locationSearchResults: [],
    isLocationSearchLoading: false,
    onOpenLocationPicker: () => {},
    locationPicker,
    selectedStatuses: [],
    onToggleStatus: () => {},
    minOpenSlotsText: '',
    onMinOpenSlotsTextChange: () => {},
    onClearOpenSlotsFilter: () => {},
    feeType: undefined,
    onToggleFeeType: () => {},
    maxFeeAmountVndText: '',
    onMaxFeeAmountVndChange: () => {},
    onClearFeeFilter: () => {},
    startTimeFilter: undefined,
    onStartTimeFilterChange: () => {},
    startTime: undefined,
    onStartTimeChange: () => {},
    onClearTimeFilter: () => {},
    isLoading: false,
    isError: false,
    hasMore: false,
    isFetchingMore: false,
    onLoadMore: () => {},
    sportsByKey,
    currentUserId: 'user-2',
    onViewDetails: () => {},
    onParticipationAction: () => {},
    isParticipationActionPending: () => false,
    availableSports: [],
    onAddSport: () => {},
    isAddingSport: false,
    isAddSportError: false,
  },
  // SessionDiscoverModal's "Discover more" footer link uses react-router's useNavigate —
  // same MemoryRouter decorator precedent CreatePostForm.stories.tsx already established.
  decorators: [
    (Story) => {
      const router = createMemoryRouter([{ path: '/', element: <Story /> }]);
      return <RouterProvider router={router} />;
    },
  ],
} satisfies Meta<typeof SessionDiscoverModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithResults: Story = {
  args: {
    sessions: [
      makeSession({ id: 1, title: 'Weekend 5-a-side' }),
      makeSession({ id: 2, title: 'Sunday pickup run', sportId: 5, sportName: 'Football' }),
    ],
  },
};

export const Empty: Story = {
  args: { sessions: [] },
};

export const Loading: Story = {
  args: { sessions: [], isLoading: true },
};

export const WithLoadMore: Story = {
  args: {
    sessions: [makeSession({ id: 1, title: 'Weekend 5-a-side' })],
    hasMore: true,
  },
};

/** CLIENT-SESSION-7 follow-up: zero sport profiles — the Discover panel is replaced by the
 * inline "add a sport first" prompt, staying on this same Dialog instead of opening a second one. */
export const NoSportProfilesYet: Story = {
  args: {
    sportsByKey: {} as Record<SportKey, SportProfile>,
    sessions: [],
    availableSports: Object.keys(sportsByKey),
  },
};
