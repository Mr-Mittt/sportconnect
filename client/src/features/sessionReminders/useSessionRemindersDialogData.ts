import { useMemo, useState } from 'react';
import { useFavoriteLocation } from '@/features/location/hooks/useFavoriteLocation';
import { useFavoriteLocations } from '@/features/location/hooks/useFavoriteLocations';
import { useUnfavoriteLocation } from '@/features/location/hooks/useUnfavoriteLocation';
import { useLocationPickerData } from '@/features/location/useLocationPickerData';
import { useMyProfile } from '@/features/profile/useMyProfile';
import { useRawMySportProfiles } from '@/shared/hooks/useRawMySportProfiles';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { sportProfileForId } from '@/shared/lib/sportProfileFromId';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import { getViewerZoneId } from '@/shared/lib/viewerZone';
import type { Location } from '@/shared/types/location';
import {
  buildReminderPayload,
  followFromDay,
  validateReminderForm,
  type ReminderFormError,
  type ReminderFormValues,
} from './reminderForm';
import type { ReminderAreaType, ReminderTimeMode, SessionReminder } from './types';
import { useCreateSessionReminder } from './useCreateSessionReminder';
import { useDeleteSessionReminder } from './useDeleteSessionReminder';
import { useReminderVenueNames } from './useReminderVenueNames';
import { MAX_SESSION_REMINDERS, useSessionReminders } from './useSessionReminders';

export type ReminderDialogView =
  { kind: 'list' } | { kind: 'form' } | { kind: 'detail'; reminderId: number };

interface UseSessionRemindersDialogDataArgs {
  isOpen: boolean;
  /** The discover page's active sport: the form's sport starts as this (owner, 2026-12-24). */
  activeSportId: number | undefined;
  /** A venue to start the form with (the one venue chosen in the discover filters), or `null`. */
  prefillLocation: Location | null;
  /** The footer button opens straight in the add form; the header button opens the list. */
  startInForm: boolean;
}

/**
 * `SessionRemindersDialog`'s data boundary (CLIENT-SESSION-85): the list, the add form and the detail view of one dialog, so no
 * second modal is nested. The parent remounts it for every open (a `key`), so the initial form values are read once from the
 * arguments and never reset by an effect. Composes the three reminder hooks, the profile (its region), the player's sports and the
 * session form's own venue picker (`useLocationPickerData` + favorites), so `SessionRemindersDialog` stays presentational.
 */
export function useSessionRemindersDialogData({
  isOpen,
  activeSportId,
  prefillLocation,
  startInForm,
}: UseSessionRemindersDialogDataArgs) {
  const [view, setView] = useState<ReminderDialogView>(
    startInForm ? { kind: 'form' } : { kind: 'list' },
  );
  const [form, setForm] = useState<ReminderFormValues>(() => ({
    sportId: activeSportId ?? null,
    area: 'LOCATION',
    location:
      prefillLocation !== null && prefillLocation.sportId === activeSportId
        ? prefillLocation
        : null,
    timeMode: 'WINDOW',
    from: '',
    to: '',
  }));
  const [showErrors, setShowErrors] = useState(false);
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);

  const profile = useMyProfile();
  const regionName = profile.data?.regionName ?? null;
  const hasProfileRegion = (profile.data?.regionId ?? null) !== null;

  const remindersQuery = useSessionReminders(isOpen);
  const reminders: SessionReminder[] = remindersQuery.data ?? [];
  const venueNames = useReminderVenueNames(reminders.map((reminder) => reminder.locationId));

  const rawSportProfiles = useRawMySportProfiles();
  const sportOptions = useMemo(
    () =>
      (rawSportProfiles.data ?? [])
        .filter((profileRow) => profileRow.isActive)
        .map((profileRow) => ({
          id: profileRow.sportId,
          label: sportProfileForId(profileRow.sportId)?.label ?? profileRow.sportName,
        })),
    [rawSportProfiles.data],
  );

  const createMutation = useCreateSessionReminder();
  const deleteMutation = useDeleteSessionReminder();

  const favoriteLocationsQuery = useFavoriteLocations(
    form.sportId ?? undefined,
    isOpen && view.kind === 'form',
  );
  const favoriteLocationIds = useMemo(
    () => new Set((favoriteLocationsQuery.data?.content ?? []).map((location) => location.id)),
    [favoriteLocationsQuery.data],
  );
  const favoriteLocationMutation = useFavoriteLocation();
  const unfavoriteLocationMutation = useUnfavoriteLocation();
  const toggleFavoriteLocation = (location: Location) => {
    if (form.sportId === null) return;
    const payload = { locationId: location.id, sportId: form.sportId };
    if (favoriteLocationIds.has(location.id)) {
      unfavoriteLocationMutation.mutate(payload);
    } else {
      favoriteLocationMutation.mutate(payload);
    }
  };
  const firstCatalogSportId = useSportCatalogStore((state) => state.sports[0]?.id);
  const closeLocationPicker = () => setIsLocationPickerOpen(false);
  const locationPickerData = useLocationPickerData(
    form.sportId ?? firstCatalogSportId ?? 0,
    isLocationPickerOpen,
    (location) => setForm((previous) => ({ ...previous, location })),
    closeLocationPicker,
  );
  const locationPicker = {
    isOpen: isLocationPickerOpen,
    onClose: closeLocationPicker,
    ...locationPickerData,
    favoriteLocationIds,
    onToggleFavorite: toggleFavoriteLocation,
    isTogglingFavorite: favoriteLocationMutation.isPending || unfavoriteLocationMutation.isPending,
  };

  const errors: ReminderFormError[] = validateReminderForm(form);

  const setSport = (sportId: number) =>
    setForm((previous) => ({
      ...previous,
      sportId,
      // A venue belongs to one sport: changing the sport drops a venue of the old one.
      location:
        previous.location !== null && previous.location.sportId === sportId
          ? previous.location
          : null,
    }));
  const setArea = (area: ReminderAreaType) => setForm((previous) => ({ ...previous, area }));
  const setTimeMode = (timeMode: ReminderTimeMode) =>
    setForm((previous) => ({ ...previous, timeMode }));
  /** A new "from" day carries an already chosen "to" with it (same time, same distance in days). */
  const setFrom = (from: string) =>
    setForm((previous) => ({
      ...previous,
      from,
      to: followFromDay(previous.from, from, previous.to),
    }));
  const setTo = (to: string) => setForm((previous) => ({ ...previous, to }));
  const selectLocation = (location: Location) => setForm((previous) => ({ ...previous, location }));

  const submit = () => {
    setShowErrors(true);
    if (errors.length > 0) return;
    createMutation.mutate(buildReminderPayload(form, getViewerZoneId()), {
      onSuccess: () => {
        setShowErrors(false);
        setView({ kind: 'list' });
      },
    });
  };

  const openForm = () => {
    createMutation.reset();
    setShowErrors(false);
    setView({ kind: 'form' });
  };

  return {
    view,
    onShowList: () => setView({ kind: 'list' }),
    onOpenForm: openForm,
    onShowDetail: (reminderId: number) => setView({ kind: 'detail', reminderId }),

    reminders,
    isLoading: remindersQuery.isLoading,
    isError: remindersQuery.isError,
    isAtLimit: reminders.length >= MAX_SESSION_REMINDERS,
    venueNames,
    sportLabel: (sportId: number) => sportProfileForId(sportId)?.label ?? '',
    onDelete: (reminderId: number) => deleteMutation.mutate(reminderId),
    deletingId: deleteMutation.isPending ? (deleteMutation.variables ?? null) : null,

    form,
    sportOptions,
    regionName,
    hasProfileRegion,
    isProfileLoading: profile.isLoading,
    errors,
    showErrors,
    onSportChange: setSport,
    onAreaChange: setArea,
    onTimeModeChange: setTimeMode,
    onFromChange: setFrom,
    onToChange: setTo,
    onSelectLocation: selectLocation,
    onOpenLocationPicker: () => setIsLocationPickerOpen(true),
    favoriteLocations: favoriteLocationsQuery.data?.content ?? [],
    isFavoriteLocationsLoading: favoriteLocationsQuery.isLoading,
    locationPicker,
    onSubmit: submit,
    isSaving: createMutation.isPending,
    saveError: createMutation.isError ? (getCodedErrorMessage(createMutation.error) ?? null) : null,
    hasSaveError: createMutation.isError,
  };
}
