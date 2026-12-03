import { useTranslation } from 'react-i18next';
import { ChoiceDialog } from '../../sessionConfig/components/ChoiceDialog';

interface LeaveSeasonDialogProps {
  isOpen: boolean;
  /** "Keep editing": the form stays as it is (also Escape, the close X and a click outside). */
  onStay: () => void;
  /** "Leave": what was entered is dropped and the pending move goes on. */
  onLeave: () => void;
}

/**
 * CLIENT-SESSION-43 (owner, 2026-12-02): "Leave without saving?" for a season form with unsaved changes, asked before Back, Discard or another segment pill closes it
 * (the same wording and buttons as the session form's). Leaving the Statistics tab altogether goes through the group page's own unsaved-changes dialog instead.
 */
export function LeaveSeasonDialog({ isOpen, onStay, onLeave }: LeaveSeasonDialogProps) {
  const { t } = useTranslation('statistics');
  return (
    <ChoiceDialog
      isOpen={isOpen}
      title={t('group.seasons.leave.title')}
      body={t('group.seasons.leave.body')}
      choices={[
        { key: 'stay', label: t('group.seasons.leave.stay'), variant: 'outline', onSelect: onStay },
        { key: 'leave', label: t('group.seasons.leave.leave'), variant: 'danger', onSelect: onLeave },
      ]}
      onClose={onStay}
    />
  );
}
