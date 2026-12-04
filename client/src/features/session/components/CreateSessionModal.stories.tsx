import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import type { FriendUser } from '@/features/friends/types';
import type { LocationPickerProps } from '@/features/location/components/LocationPicker';
import type { Location } from '@/shared/types/location';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { CreateSessionModal } from './CreateSessionModal';

// CLIENT-SESSION-4: the "Invite your friend" field's own client-side filter over this list —
// enough rows here to demo the 3+ character search actually narrowing results in Storybook.
const friends: FriendUser[] = [
  { id: 'friend-1', fullName: 'Priya Shah', avatarUrl: null, coverUrl: null, bio: null },
  { id: 'friend-2', fullName: 'Priyanka Rao', avatarUrl: null, coverUrl: null, bio: null },
  { id: 'friend-3', fullName: 'Jordan Lee', avatarUrl: null, coverUrl: null, bio: null },
];

// Real usage builds this from a partial API result via Object.fromEntries + a cast (see
// useMatchesPageData.ts/HomeFeedPage.tsx) — the single-sport-profile stories below mirror a
// caller who genuinely only has one, not all three keys.
const soleFootballSport = { football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' } } as Record<SportKey, SportProfile>;

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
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

// CLIENT-SESSION-5: populates the location field's favorites dropdown.
const favoriteLocations: Location[] = [
  location,
  { ...location, id: 2, name: 'Lakeside Courts', address: '4 Lake Rd' },
];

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

const meta = {
  title: 'Session/CreateSessionModal',
  component: CreateSessionModal,
  args: {
    isOpen: true,
    onClose: () => {},
    sportsByKey,
    selectedLocation: null,
    onOpenLocationPicker: () => {},
    locationPicker,
    onEffectiveSportChange: () => {},
    favoriteLocations,
    isFavoriteLocationsLoading: false,
    onSelectLocation: () => {},
    friends,
    isFriendsLoading: false,
    onSubmit: () => {},
    isSubmitting: false,
    isError: false,
    sessionAttributeSchema: null,
    sessionAttributeValues: {},
    onSessionAttributeChange: () => {},
    availableSports: [],
    onAddSport: () => {},
    isAddingSport: false,
    isAddSportError: false,
  },
} satisfies Meta<typeof CreateSessionModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No `activeSport` and more than one sport profile — prefills the first one (`sportsByKey`'s
 * own order, "football" here). CLIENT-SESSION-21: neither Location nor Fee is picked, so the
 * amber "will be created as Preparing" banner shows by default. */
export const Default: Story = {};

/** `activeSport` set to a real sport pre-selects the Sport field. */
export const SportPreselectedFromActivePill: Story = {
  args: { activeSport: 'basketball' },
};

/** Only one sport profile at all pre-selects it regardless of `activeSport`. */
export const SportPreselectedFromSoleProfile: Story = {
  args: {
    sportsByKey: soleFootballSport,
    activeSport: 'all',
  },
};

/** CLIENT-SESSION-21: Location is picked but Fee still isn't (no `feeType` prop exists to
 * pre-set — it's local component state, chosen only via checking a fee checkbox) — the Preparing
 * banner still shows, now for Fee alone. */
export const LocationChosen: Story = {
  args: { activeSport: 'basketball', selectedLocation: location },
};

/** CLIENT-SESSION-52: the footer switch turned off: the private hint and the warning across the footer. */
export const PrivateSession: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('switch', { name: 'Public session' }));
  },
};

export const Submitting: Story = {
  args: { activeSport: 'basketball', selectedLocation: location, isSubmitting: true },
};

export const SubmitError: Story = {
  args: { activeSport: 'basketball', selectedLocation: location, isError: true },
};

/** CLIENT-SESSION-5: the location field's favorites dropdown with no favorites for this sport yet. */
export const NoFavoriteLocationsYet: Story = {
  args: { activeSport: 'basketball', favoriteLocations: [] },
};

/** CLIENT-SESSION-7 follow-up: zero sport profiles — the whole form is replaced by the inline
 * "add a sport first" prompt, staying on this same Dialog instead of opening a second one. */
export const NoSportProfilesYet: Story = {
  args: {
    sportsByKey: {} as Record<SportKey, SportProfile>,
    availableSports: Object.keys(sportsByKey),
  },
};

/** CLIENT-SESSION-15: the "Session detail" section renders the sport's session attribute schema
 * (A17). `racketBrand` is a `prefillable` (#ref) node shown here already seeded from the creator's
 * profile; `format` is an "own" node on its `defaultValue`. The whole section is hidden when
 * `sessionAttributeSchema` is `null` (every other story). */
export const WithSessionAttributes: Story = {
  args: {
    activeSport: 'basketball',
    sessionAttributeSchema: {
      groups: [
        {
          key: 'match',
          label: 'Match details',
          isAvailable: true,
          attributes: [
            {
              key: 'racketBrand',
              label: 'Racket brand',
              type: 'STRING',
              isAvailable: true,
              prefillable: true,
              prefillKey: 'gear/racketBrand',
            },
            {
              key: 'format',
              label: 'Format',
              type: 'STRING',
              isAvailable: true,
              defaultValue: 'Doubles',
            },
          ],
        },
      ],
    },
    sessionAttributeValues: { 'match/racketBrand': 'Yonex Astrox 88D', 'match/format': 'Doubles' },
  },
};

/** CLIENT-GROUP-SESSION-1: the form of a group session: the group's sport (no select), no slots or visibility switch, auto approve on, and "All members". */
export const GroupMode: Story = {
  args: {
    group: { id: 5, sportId: 2, name: 'Saigon Tennis Club' },
    audienceSearch: { query: '', onQueryChange: () => {}, results: [], isSearching: false, isSearchError: false },
  },
};

/** CLIENT-GROUP-SESSION-1: "Specific members" chosen, the search typed and its results listed under the box. */
export const GroupModeSpecificMembers: Story = {
  args: {
    group: { id: 5, sportId: 2, name: 'Saigon Tennis Club' },
    audienceSearch: {
      query: 'li',
      onQueryChange: () => {},
      results: [
        { id: 'm-1', name: 'Linh Tran', avatarUrl: null },
        { id: 'm-2', name: 'Minh Le', avatarUrl: null },
      ],
      isSearching: false,
      isSearchError: false,
    },
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('radio', { name: 'Specific members' }));
    await userEvent.click(await body.findByRole('button', { name: /Linh Tran/ }));
  },
};
