import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Location } from '@/shared/types/location';
import { ReminderForm } from './ReminderForm';

const venue: Location = {
  id: 77,
  sportId: 5,
  sportName: 'Football',
  name: 'Court A',
  address: null,
  latitude: null,
  longitude: null,
  sourceMapsUrl: null,
  claimedByVendorId: null,
  createdBy: 'user-1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const meta = {
  title: 'SessionReminders/ReminderForm',
  component: ReminderForm,
  args: {
    values: { sportId: 5, area: 'LOCATION', location: null, timeMode: 'WINDOW', from: '', to: '' },
    sportOptions: [
      { id: 5, label: 'Football' },
      { id: 6, label: 'Basketball' },
    ],
    regionName: 'Hanoi',
    hasProfileRegion: true,
    isProfileLoading: false,
    errors: [],
    showErrors: false,
    onSportChange: () => {},
    onAreaChange: () => {},
    onTimeModeChange: () => {},
    onFromChange: () => {},
    onToChange: () => {},
    favoriteLocations: [venue],
    isFavoriteLocationsLoading: false,
    onSelectLocation: () => {},
    onOpenLocationPicker: () => {},
    onSubmit: () => {},
    onBack: () => {},
    isSaving: false,
    saveError: null,
    hasSaveError: false,
  },
} satisfies Meta<typeof ReminderForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sport is pre-filled with the active sport; a venue reminder, a window. */
export const Default: Story = {};
export const WithVenueAndRegionSelected: Story = {
  args: {
    values: {
      sportId: 5,
      area: 'PROFILE_REGION',
      location: venue,
      timeMode: 'BEFORE',
      from: '',
      to: '2026-12-26T12:00',
    },
  },
};
/** The profile has no region: "Your region" is disabled with its hint. */
export const NoProfileRegion: Story = { args: { regionName: null, hasProfileRegion: false } };
export const WithValidationErrors: Story = {
  args: {
    values: {
      sportId: 5,
      area: 'LOCATION',
      location: null,
      timeMode: 'WINDOW',
      from: '2026-12-25T18:00',
      to: '2026-12-25T17:00',
    },
    errors: ['location', 'order'],
    showErrors: true,
  },
};
export const Saving: Story = { args: { isSaving: true } };
export const SaveFailed: Story = {
  args: {
    hasSaveError: true,
    saveError: 'You already have 10 reminders. Delete one to add another.',
  },
};
