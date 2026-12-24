import { useTranslation } from 'react-i18next';
import { LocationPicker } from '@/features/location/components/LocationPicker';
import { EmptyHint } from '@/shared/components/EmptyHint';
import type { Location } from '@/shared/types/location';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { describeReminderPlace, describeReminderRule } from '../reminderText';
import { useSessionRemindersDialogData } from '../useSessionRemindersDialogData';
import { ReminderDetail } from './ReminderDetail';
import { ReminderForm } from './ReminderForm';
import { ReminderList } from './ReminderList';

interface SessionRemindersDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The discover page's active sport, the form's starting sport. */
  activeSportId: number | undefined;
  /** The one venue chosen in the discover filters, to start the form with; `null` otherwise. */
  prefillLocation: Location | null;
  /** `true` from the discover footer ("Not found? Set a reminder."): open on the add form instead of the list. */
  startInForm: boolean;
}

/**
 * CLIENT-SESSION-85: a player's session reminders, in one dialog with three views (the list, the add form, a reminder's detail) so
 * no second modal is nested. A container: it calls `useSessionRemindersDialogData` and hands plain props to the presentational
 * `ReminderRow`, `ReminderForm` and `ReminderDetail`. The parent remounts it for every open (a `key`), so each open starts clean.
 * The venue picker is the session form's own `LocationPicker`, opened over this dialog the way `CreateSessionModal` opens it.
 */
export function SessionRemindersDialog({
  isOpen,
  onClose,
  activeSportId,
  prefillLocation,
  startInForm,
}: SessionRemindersDialogProps) {
  const { t } = useTranslation('session');
  const data = useSessionRemindersDialogData({
    isOpen,
    activeSportId,
    prefillLocation,
    startInForm,
  });
  const { view } = data;

  const detailReminder =
    view.kind === 'detail'
      ? data.reminders.find((reminder) => reminder.id === view.reminderId)
      : undefined;
  const title =
    view.kind === 'form'
      ? t('reminders.newTitle')
      : view.kind === 'detail'
        ? t('reminders.detailTitle')
        : t('reminders.title');

  const placeOf = (reminder: (typeof data.reminders)[number]) =>
    describeReminderPlace(reminder, data.venueNames, data.regionName, t);

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="p-4">
          <DialogHeader title={title} className="mb-3" />

          {view.kind === 'list' && (
            <ReminderList
              items={data.reminders.map((reminder) => ({
                id: reminder.id,
                sportLabel: data.sportLabel(reminder.sportId),
                placeLabel: placeOf(reminder),
                ruleText: describeReminderRule(reminder, t),
              }))}
              isLoading={data.isLoading}
              isError={data.isError}
              isAtLimit={data.isAtLimit}
              deletingId={data.deletingId}
              onAdd={data.onOpenForm}
              onDetail={data.onShowDetail}
              onDelete={data.onDelete}
            />
          )}

          {view.kind === 'form' && (
            <ReminderForm
              values={data.form}
              sportOptions={data.sportOptions}
              regionName={data.regionName}
              hasProfileRegion={data.hasProfileRegion}
              isProfileLoading={data.isProfileLoading}
              errors={data.errors}
              showErrors={data.showErrors}
              onSportChange={data.onSportChange}
              onAreaChange={data.onAreaChange}
              onTimeModeChange={data.onTimeModeChange}
              onFromChange={data.onFromChange}
              onToChange={data.onToChange}
              favoriteLocations={data.favoriteLocations}
              isFavoriteLocationsLoading={data.isFavoriteLocationsLoading}
              onSelectLocation={data.onSelectLocation}
              onOpenLocationPicker={data.onOpenLocationPicker}
              onSubmit={data.onSubmit}
              onBack={data.onShowList}
              isSaving={data.isSaving}
              saveError={data.saveError}
              hasSaveError={data.hasSaveError}
            />
          )}

          {view.kind === 'detail' &&
            (detailReminder === undefined ? (
              <div className="flex flex-col gap-3">
                <EmptyHint>{t('reminders.empty')}</EmptyHint>
                <div className="flex justify-start">
                  <Button type="button" variant="outline" onClick={data.onShowList}>
                    {t('reminders.back')}
                  </Button>
                </div>
              </div>
            ) : (
              <ReminderDetail
                sportLabel={data.sportLabel(detailReminder.sportId)}
                placeLabel={placeOf(detailReminder)}
                ruleText={describeReminderRule(detailReminder, t)}
                zoneId={detailReminder.zoneId}
                createdAt={detailReminder.createdAt}
                onBack={data.onShowList}
              />
            ))}
        </DialogContent>
      </Dialog>
      <LocationPicker {...data.locationPicker} />
    </>
  );
}
