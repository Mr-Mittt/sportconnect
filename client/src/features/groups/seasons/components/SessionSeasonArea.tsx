import { useTranslation } from 'react-i18next';
import { ChoiceDialog } from '../../sessionConfig/components/ChoiceDialog';
import type { SessionSeasonAreaData } from '../seasonAreaState';
import { SessionSeasonAreaView } from './SessionSeasonAreaView';

interface SessionSeasonAreaProps {
  data: SessionSeasonAreaData;
}

/**
 * CLIENT-SESSION-67: the season area of a group session's detail (the left-aligned row of its bottom bar) and the confirmation of Remove. Presentational: the data
 * and the calls come from `useSessionSeasonAreaData` through the session detail's data hook, like everything else in the modal. Remove asks first and says its
 * games come out of the season's numbers at once; Add and Re-add act at once.
 */
export function SessionSeasonArea({ data }: SessionSeasonAreaProps) {
  const { t } = useTranslation('statistics');
  const name = data.removing?.name ?? '';
  return (
    <>
      <SessionSeasonAreaView
        state={data.state}
        isPending={data.isPending}
        errorText={data.removing === null ? data.errorText : undefined}
        onAction={data.onAction}
      />
      <ChoiceDialog
        centered
        isOpen={data.removing !== null}
        title={t('group.seasons.area.removeDialog.title', { name })}
        body={t('group.seasons.area.removeDialog.body', { name })}
        errorText={data.errorText}
        choices={[
          {
            key: 'back',
            label: t('group.seasons.area.removeDialog.back'),
            variant: 'outline',
            onSelect: data.onCancelRemove,
          },
          {
            key: 'confirm',
            label: t('group.seasons.area.removeDialog.confirm'),
            variant: 'danger',
            disabled: data.isPending,
            onSelect: data.onConfirmRemove,
          },
        ]}
        onClose={data.onCancelRemove}
      />
    </>
  );
}
