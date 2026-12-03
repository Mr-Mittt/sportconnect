import { useEffect, useState } from 'react';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { statColumnLabel, STAT_KEYS } from '@/shared/lib/statsCatalog';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Switch } from '@/shared/ui/switch';
import {
  canToggleStat,
  draftForSportDefault,
  draftFromEffective,
  draftToConfig,
  isDraftDirty,
  isSportDefault,
  setStat,
  type StatsListDraft,
} from '../statsListDraft';
import type { EffectiveStatsConfig, GroupStatsConfig } from '../types';
import { ChoiceDialog } from './ChoiceDialog';

interface GroupStatsListPartProps {
  /** The list in force: the draft starts as this. The caller gives the part a `key` that changes with it, so a saved list resets the draft. */
  effective: EffectiveStatsConfig;
  /** The sport's own list of stats (what "Reset to default" fills in); `null` while unknown: the reset is then disabled. */
  sportColumns: readonly string[] | null;
  /** An owner or admin edits; a member reads the list as text. */
  canEdit: boolean;
  /** The group's switch is off: the list is read-only whoever looks. */
  disabled: boolean;
  /** Sends the group's own list. */
  onSave: (config: GroupStatsConfig) => void;
  /** Clears the group's own list (the sport's applies): what Save sends when the list is the sport's default. */
  onReset: () => void;
  isSaving: boolean;
  errorText?: string;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-SESSION-62 (SESSION-84): the body of the **Statistics** part: the group's one list of stats, a **switch per catalog stat** (a stat in the list is
 * counted for the group's members and boards), the reason a stat cannot be switched (the sport turned it off, or a formula needs a stat the sport turned
 * off: read-only; a stat the sport does not list can be added), and the `sessions` options under that stat while it is on. Edited freely, saved **once**
 * by Save (the primary button, like the Permission section's) after a confirmation (a change counts from then on and a post tells the group).
 * **Undo** (left of Save, asked first) rolls every unsaved change back. **Reset to default** (asked first) fills the form with the sport's list and
 * changes nothing until Save; a list equal to the sport's is saved as "no list of its own". The part tells the Settings tab when it holds unsaved
 * changes, so leaving the tab can warn.
 */
export function GroupStatsListPart({
  effective,
  sportColumns,
  canEdit,
  disabled,
  onSave,
  onReset,
  isSaving,
  errorText,
  i18nOverridePrefix,
}: GroupStatsListPartProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [draft, setDraft] = useState<StatsListDraft>(() => draftFromEffective(effective));
  const [pending, setPending] = useState<'save' | 'undo' | 'reset' | null>(null);
  const editable = canEdit && !disabled;
  const dirty = isDraftDirty(draft, effective);
  const sportDefault = sportColumns === null ? null : draftForSportDefault(sportColumns, effective);
  const canReset = sportDefault !== null && !isSportDefault(draft, sportDefault);
  const blinking = useSettingsDirtyStore((state) => state.blinking === 'statistics');
  const start = draftFromEffective(effective);
  // "Check unsaved changes": the rows that hold an unsaved change blink, not the Save box
  const sessionsOptionsChanged =
    draft.columns.includes('sessions') && start.columns.includes('sessions') && JSON.stringify(draft.sessions) !== JSON.stringify(start.sessions);
  const setDirtyFlag = useSettingsDirtyStore((state) => state.setDirty);
  useEffect(() => {
    setDirtyFlag('statistics', dirty);
    return () => setDirtyFlag('statistics', false);
  }, [dirty, setDirtyFlag]);

  const toggleWhen = (value: 'joined' | 'atLeast1Game') => {
    const has = draft.sessions.when.includes(value);
    const when = has ? draft.sessions.when.filter((w) => w !== value) : [...draft.sessions.when, value];
    if (when.length === 0) return; // a session must count for something
    setDraft({ ...draft, sessions: { ...draft.sessions, when } });
  };

  const confirmSave = () => {
    if (sportDefault !== null && isSportDefault(draft, sportDefault)) onReset();
    else onSave(draftToConfig(draft));
  };

  const dialogKey = pending ?? 'save';
  const dialogTexts = {
    save: { title: 'settings.statsList.saveDialog.title', body: 'settings.statsList.saveDialog.body', confirm: 'settings.statsList.saveDialog.confirm' },
    undo: { title: 'settings.undoDialog.title', body: 'settings.undoDialog.body', confirm: 'settings.undoDialog.confirm' },
    reset: { title: 'settings.statsList.resetDialog.title', body: 'settings.statsList.resetDialog.body', confirm: 'settings.statsList.resetDialog.confirm' },
  }[dialogKey];

  return (
    <div className="flex flex-col" data-testid="stats-list-part">
      {STAT_KEYS.map((key) => {
        const on = draft.columns.includes(key);
        const reason = effective.off[key];
        const locked = !canToggleStat(key, effective);
        const note =
          locked || (reason === 'NOT_IN_LIST' && !on)
            ? t(`settings.statsList.reason.${reason ?? 'NOT_IN_LIST'}`)
            : null;
        return (
          <div key={key} data-stat-row={key}>
            <div
              className={`border-hairline-t flex items-center justify-between gap-3 border-border py-2 first:border-t-0 ${blinking && on !== start.columns.includes(key) ? 'settings-blink' : ''}`}
              data-blink={blinking && on !== start.columns.includes(key) ? 'true' : undefined}
            >
              <div className="min-w-0">
                <div className="text-2sm text-text-primary">{statColumnLabel(key)}</div>
                {note !== null && <div className="text-2xs text-text-muted">{note}</div>}
              </div>
              {editable ? (
                <Switch
                  checked={on}
                  onCheckedChange={(next) => setDraft(setStat(draft, key, next))}
                  disabled={locked}
                  aria-label={statColumnLabel(key)}
                />
              ) : (
                <span className="text-2sm text-text-secondary">{on ? t('settings.on') : t('settings.off')}</span>
              )}
            </div>
            {key === 'sessions' && on && (
              <fieldset
                className={`mb-1.5 rounded-lg border-hairline border-border bg-surface-1 px-3 py-2.5 text-2xs ${blinking && sessionsOptionsChanged ? 'settings-blink' : ''}`}
                data-blink={blinking && sessionsOptionsChanged ? 'true' : undefined}
                disabled={!editable}
              >
                <legend className="sr-only">{t('settings.statsList.sessions.caption')}</legend>
                <div className="mb-1.5 text-text-secondary" aria-hidden="true">
                  {t('settings.statsList.sessions.caption')}
                </div>
                {(['joined', 'atLeast1Game'] as const).map((value) => (
                  <label key={value} className="my-0.5 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draft.sessions.when.includes(value)}
                      onChange={() => toggleWhen(value)}
                    />
                    {t(`settings.statsList.sessions.${value}`)}
                  </label>
                ))}
                <div
                  role="group"
                  aria-label={t('settings.statsList.sessions.combine')}
                  className="mt-1.5 inline-flex overflow-hidden rounded-full border-hairline border-border-strong"
                >
                  {(['OR', 'AND'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={draft.sessions.combine === value}
                      onClick={() => setDraft({ ...draft, sessions: { ...draft.sessions, combine: value } })}
                      className={`cursor-pointer px-3 py-1 ${
                        draft.sessions.combine === value
                          ? 'bg-bg-accent font-medium text-text-accent'
                          : 'bg-surface-2 text-text-secondary'
                      }`}
                    >
                      {t(`settings.statsList.sessions.${value}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        );
      })}

      {errorText !== undefined && (
        <p role="alert" className="mt-2 rounded-lg bg-bg-danger px-2.5 py-2 text-2xs text-text-danger">
          {errorText}
        </p>
      )}

      {editable && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!canReset || isSaving} onClick={() => setPending('reset')}>
              {t('settings.statsList.resetDefault')}
            </Button>
            <span className="flex-1" />
            <Button type="button" size="sm" variant="outline" disabled={!dirty || isSaving} onClick={() => setPending('undo')}>
              {t('settings.undo')}
            </Button>
            <Button type="button" size="sm" variant="primary" disabled={!dirty || isSaving} onClick={() => setPending('save')}>
              {isSaving ? t('settings.statsList.saving') : t('settings.statsList.save')}
            </Button>
          </div>
          <p className="mt-2 text-2xs text-text-muted">{t('settings.statsList.fine')}</p>
        </div>
      )}

      <ChoiceDialog
        isOpen={pending !== null}
        title={t(dialogTexts.title)}
        body={t(dialogTexts.body)}
        choices={[
          { key: 'back', label: t('settings.statsList.back'), variant: 'outline', onSelect: () => setPending(null) },
          {
            key: 'confirm',
            label: t(dialogTexts.confirm),
            variant: 'primary',
            onSelect: () => {
              if (pending === 'save') confirmSave();
              else if (pending === 'undo') setDraft(draftFromEffective(effective));
              else if (pending === 'reset' && sportDefault !== null) setDraft(sportDefault);
              setPending(null);
            },
          },
        ]}
        onClose={() => setPending(null)}
      />
    </div>
  );
}
