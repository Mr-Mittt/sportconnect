import { useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { ToggleFieldRow } from '../../components/ToggleFieldRow';
import type { GroupStatisticsSettingData } from '../useGroupStatisticsSetting';
import { ChoiceDialog } from './ChoiceDialog';

interface GroupStatisticsSectionProps {
  /** The owner or an admin change the switch; a member only reads it. */
  canEdit: boolean;
  data: GroupStatisticsSettingData;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-SESSION-60: the body of the group settings' "Statistics and leaderboard" section: the On/Off row (the same row as the Sessions
 * section's), a hint that says what the switch does, and a confirmation in both directions (each change also writes a post the whole group
 * sees). The caller does not render the section while `data.statisticsEnabled` is not a boolean. Each change saves at once; this is not part
 * of the settings tab's draft/Save/unsaved-changes guard. Presentational: it owns only which confirmation is open.
 */
export function GroupStatisticsSection({ canEdit, data, i18nOverridePrefix }: GroupStatisticsSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [pending, setPending] = useState<'on' | 'off' | null>(null);

  if (typeof data.statisticsEnabled !== 'boolean') return null;

  const close = () => setPending(null);
  const confirm = () => {
    if (pending === null) return;
    data.onSet(pending === 'on');
    close();
  };

  return (
    <div className="flex flex-col gap-2">
      <ToggleFieldRow
        label={t('settings.statistics.label')}
        description={t('settings.statistics.desc')}
        value={data.statisticsEnabled}
        canEdit={canEdit}
        onChange={(next) => setPending(next ? 'on' : 'off')}
        t={t}
      />
      <p className="text-2xs text-text-muted">{t('settings.statistics.hint')}</p>
      {data.isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {data.errorText ?? t('settings.statistics.error')}
        </p>
      )}

      <ChoiceDialog
        isOpen={pending !== null}
        title={t(pending === 'off' ? 'settings.statistics.offDialog.title' : 'settings.statistics.onDialog.title')}
        body={t(pending === 'off' ? 'settings.statistics.offDialog.body' : 'settings.statistics.onDialog.body')}
        choices={[
          { key: 'back', label: t('settings.statistics.back'), variant: 'outline', onSelect: close },
          {
            key: 'confirm',
            label: t(pending === 'off' ? 'settings.statistics.offDialog.confirm' : 'settings.statistics.onDialog.confirm'),
            variant: 'primary',
            onSelect: confirm,
          },
        ]}
        onClose={close}
      />
    </div>
  );
}
