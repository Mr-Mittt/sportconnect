import { useState } from 'react';
import { useLocaleStore } from '@/app/localeStore';
import { formatCalendarDate } from '@/shared/lib/zonedDate';
import { isRecounting } from '@/shared/types/statsReset';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import type { GroupStatsResetSettingData } from '../useGroupStatsResetSetting';
import { ChoiceDialog } from './ChoiceDialog';

interface GroupStatsResetSectionProps {
  /** The owner or an admin change the date; a member only reads it. */
  canEdit: boolean;
  data: GroupStatsResetSettingData;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-SESSION-82 (SESSION-105): the leaderboard-reset row of the group settings' statistics section. The group's member statistics and leaderboard
 * count only the games from the picked date (today at the latest and not before the group was created, read in the group's timezone); the all-time
 * numbers stay. An owner or admin picks a date and confirms, or clears the reset (confirmed too); each change saves at once and the recount runs in
 * the background, so while the reset is `PENDING` or `FAILED` (the server retries a failure by itself) the date field and both buttons are disabled.
 * Not part of the settings tab's draft/Save guard. Presentational: it owns the date being typed and which confirmation is open.
 */
export function GroupStatsResetSection({ canEdit, data, i18nOverridePrefix }: GroupStatsResetSectionProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const locale = useLocaleStore((state) => state.locale);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<'set' | 'clear' | null>(null);

  const { reset } = data;
  if (reset === null || reset === undefined) return null;

  const recounting = isRecounting(reset.resetState);
  const current = reset.resetDate;
  const shown = (date: string) => formatCalendarDate(date, locale);
  const valid = draft !== '' && draft >= data.minDate && draft <= data.maxDate && draft !== current;
  const busy = recounting || data.isSaving;

  const close = () => setPending(null);
  const confirm = () => {
    if (pending === 'set' && draft !== '') data.onSet(draft);
    if (pending === 'clear') data.onSet(null);
    setDraft('');
    close();
  };

  return (
    <div className="border-hairline-t flex flex-col gap-2 border-border pt-3.5" data-testid="stats-reset-section">
      <div>
        <div className="text-2sm font-medium text-text-primary">{t('settings.statsReset.label')}</div>
        <div className="text-2xs text-text-muted">{t('settings.statsReset.desc')}</div>
      </div>
      <p className="text-2sm text-text-secondary" data-testid="stats-reset-current">
        {current === null ? t('settings.statsReset.none') : t('settings.statsReset.current', { date: shown(current) })}
      </p>
      {recounting && (
        <p role="status" className="text-2xs text-text-muted" data-testid="stats-reset-recounting">
          {t('settings.statsReset.recounting')}
        </p>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            className="w-44"
            aria-label={t('settings.statsReset.dateLabel')}
            value={draft}
            min={data.minDate}
            max={data.maxDate}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="button" size="sm" disabled={busy || !valid} onClick={() => setPending('set')}>
            {t('settings.statsReset.apply')}
          </Button>
          {current !== null && (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setPending('clear')}>
              {t('settings.statsReset.clear')}
            </Button>
          )}
        </div>
      )}
      {data.isError && (
        <p role="alert" className="text-2xs text-text-danger">
          {data.errorText ?? t('settings.statsReset.error')}
        </p>
      )}

      <ChoiceDialog
        isOpen={pending !== null}
        title={t(pending === 'clear' ? 'settings.statsReset.clearDialog.title' : 'settings.statsReset.applyDialog.title')}
        body={
          pending === 'clear'
            ? t('settings.statsReset.clearDialog.body')
            : t('settings.statsReset.applyDialog.body', { date: draft === '' ? '' : shown(draft) })
        }
        choices={[
          { key: 'back', label: t('settings.statsReset.back'), variant: 'outline', onSelect: close },
          {
            key: 'confirm',
            label: t(pending === 'clear' ? 'settings.statsReset.clearDialog.confirm' : 'settings.statsReset.applyDialog.confirm'),
            variant: 'primary',
            onSelect: confirm,
          },
        ]}
        onClose={close}
      />
    </div>
  );
}
