import { useTranslation } from 'react-i18next';
import { LocationFavoritesDropdown } from '@/features/session/components/LocationFavoritesDropdown';
import { SessionStartTimePicker } from '@/features/session/components/SessionStartTimePicker';
import { RadioGroup } from '@/shared/ui/radio-group';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';
import { Select } from '@/shared/ui/select';
import type { Location } from '@/shared/types/location';
import type { ReminderFormError, ReminderFormValues } from '../reminderForm';
import type { ReminderAreaType, ReminderTimeMode } from '../types';

const TIME_MODES: ReminderTimeMode[] = ['WINDOW', 'BEFORE', 'AFTER'];

export interface ReminderFormProps {
  values: ReminderFormValues;
  sportOptions: Array<{ id: number; label: string }>;
  regionName: string | null;
  hasProfileRegion: boolean;
  isProfileLoading: boolean;
  /** The rules the form breaks; shown only once `showErrors` is on (after a first save attempt). */
  errors: ReminderFormError[];
  showErrors: boolean;
  onSportChange: (sportId: number) => void;
  onAreaChange: (area: ReminderAreaType) => void;
  onTimeModeChange: (mode: ReminderTimeMode) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  favoriteLocations: Location[];
  isFavoriteLocationsLoading: boolean;
  onSelectLocation: (location: Location) => void;
  onOpenLocationPicker: () => void;
  onSubmit: () => void;
  onBack: () => void;
  isSaving: boolean;
  /** The server's coded line, or `null` for a failure with no copy of its own. */
  saveError: string | null;
  hasSaveError: boolean;
}

/**
 * The add form of the reminders dialog (CLIENT-SESSION-85), presentational: sport (pre-filled with the discover page's sport), the
 * place (the player's own region, or a specific venue through the session form's picker with favorites) and a time rule (a window
 * between two times, before a time, or after a time), each time with the session form's `SessionStartTimePicker` that never offers
 * a past time. The zone is not asked: the data hook sends the browser's.
 */
export function ReminderForm({
  values,
  sportOptions,
  regionName,
  hasProfileRegion,
  isProfileLoading,
  errors,
  showErrors,
  onSportChange,
  onAreaChange,
  onTimeModeChange,
  onFromChange,
  onToChange,
  favoriteLocations,
  isFavoriteLocationsLoading,
  onSelectLocation,
  onOpenLocationPicker,
  onSubmit,
  onBack,
  isSaving,
  saveError,
  hasSaveError,
}: ReminderFormProps) {
  const { t } = useTranslation('session');
  const shown = (error: ReminderFormError) => showErrors && errors.includes(error);
  const timeErrors = (['from', 'to', 'order', 'tooLong', 'tooFar', 'past'] as const).filter(shown);

  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div>
        <Label htmlFor="reminder-sport">{t('reminders.form.sport')}</Label>
        <Select
          id="reminder-sport"
          value={values.sportId === null ? '' : String(values.sportId)}
          onChange={(event) => onSportChange(Number(event.target.value))}
        >
          {values.sportId === null && (
            <option value="">{t('reminders.form.sportPlaceholder')}</option>
          )}
          {sportOptions.map((sport) => (
            <option key={sport.id} value={sport.id}>
              {sport.label}
            </option>
          ))}
        </Select>
        {shown('sport') && (
          <p className="mt-1 text-2xs text-text-danger">{t('reminders.form.validation.sport')}</p>
        )}
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-text-secondary select-none">
          {t('reminders.form.place')}
        </span>
        <RadioGroup
          name="reminder-area"
          aria-label={t('reminders.form.place')}
          value={values.area}
          onValueChange={(value) => onAreaChange(value as ReminderAreaType)}
          options={[
            {
              value: 'PROFILE_REGION',
              label:
                regionName === null
                  ? t('reminders.form.areaRegion')
                  : t('reminders.form.areaRegionNamed', { name: regionName }),
              disabled: !hasProfileRegion,
            },
            { value: 'LOCATION', label: t('reminders.form.areaLocation') },
          ]}
        />
        {!hasProfileRegion && !isProfileLoading && (
          <p className="mt-1 text-2xs text-text-muted">{t('reminders.form.noRegionHint')}</p>
        )}
        {values.area === 'LOCATION' && (
          <div className="mt-2 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-2sm text-text-primary">
              {values.location === null ? (
                <span className="text-text-muted">{t('reminders.form.noLocation')}</span>
              ) : (
                values.location.name
              )}
            </span>
            <LocationFavoritesDropdown
              selectedLocation={values.location}
              favorites={favoriteLocations}
              isFavoritesLoading={isFavoriteLocationsLoading}
              disabled={values.sportId === null}
              onSelectFavorite={onSelectLocation}
              onOpenLocationPicker={onOpenLocationPicker}
              triggerId="reminder-location"
            />
          </div>
        )}
        {shown('location') && (
          <p className="mt-1 text-2xs text-text-danger">
            {t('reminders.form.validation.location')}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="block text-xs font-medium text-text-secondary select-none">
          {t('reminders.form.when')}
        </span>
        <RadioGroup
          name="reminder-time-mode"
          aria-label={t('reminders.form.when')}
          className="flex-row flex-wrap gap-x-4"
          value={values.timeMode}
          onValueChange={(value) => onTimeModeChange(value as ReminderTimeMode)}
          options={TIME_MODES.map((mode) => ({
            value: mode,
            label: t(`reminders.form.timeMode.${mode}`),
          }))}
        />
        {values.timeMode === 'WINDOW' && (
          <>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-text-secondary select-none">
                {t('reminders.form.from')}
              </span>
              <SessionStartTimePicker
                key="window-from"
                field={t('reminders.form.from')}
                value={values.from}
                onChange={onFromChange}
                disallowPast
              />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-text-secondary select-none">
                {t('reminders.form.to')}
              </span>
              <SessionStartTimePicker
                key="window-to"
                field={t('reminders.form.to')}
                value={values.to}
                onChange={onToChange}
                prefillWhenEmpty={false}
                followDate={values.from !== '' ? values.from.slice(0, 10) : undefined}
              />
            </div>
          </>
        )}
        {values.timeMode === 'BEFORE' && (
          <SessionStartTimePicker
            key="before"
            field={t('reminders.form.before')}
            value={values.to}
            onChange={onToChange}
            disallowPast
          />
        )}
        {values.timeMode === 'AFTER' && (
          <SessionStartTimePicker
            key="after"
            field={t('reminders.form.after')}
            value={values.from}
            onChange={onFromChange}
            disallowPast
          />
        )}
        {timeErrors.map((error) => (
          <p key={error} role="alert" className="text-2xs text-text-danger">
            {t(`reminders.form.validation.${error}`)}
          </p>
        ))}
      </div>

      {hasSaveError && (
        <p role="alert" className="text-2xs text-text-danger">
          {saveError ?? t('reminders.form.error')}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('reminders.back')}
        </Button>
        <Button type="submit" variant="primary" disabled={isSaving}>
          {isSaving ? t('reminders.form.saving') : t('reminders.form.save')}
        </Button>
      </div>
    </form>
  );
}
