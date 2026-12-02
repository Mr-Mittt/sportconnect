import { IconBan, IconInfoCircle } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { seasonEndLimit } from '@/shared/lib/seasonDates';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { cn } from '@/shared/lib/utils';
import {
  draftFromSeason,
  draftToPayload,
  emptySeasonDraft,
  isSeasonDraftDirty,
  MAX_SEASON_NAME,
  seasonProblem,
  type SeasonDraft,
} from '../seasonFormDraft';
import type { CreateSeasonPayload, Season, SeasonCollectionMode, SeasonDefaults } from '../types';
import { SeasonRuleSummary } from './SeasonRuleSummary';

interface SeasonFormProps {
  /** `null` creates a season; a season edits it (only while `SCHEDULED` and not started). */
  season: Season | null;
  /** What the form starts from (the group's stat list and rule, its timezone, today, the longest season). */
  defaults: SeasonDefaults;
  onSubmit: (payload: CreateSeasonPayload) => void;
  onDiscard: () => void;
  /** Edit only: asks to cancel the season (the caller confirms first). */
  onCancelSeason?: () => void;
  isSaving: boolean;
  /** The last save's failed line (the coded text, or the static one). */
  errorText?: string;
}

const FIELD_LABEL = 'mb-1 block text-xs font-medium text-text-secondary';

/** A radio or checkbox drawn as the reference's option card: a button with its role, the title and a description. */
function OptionCard({
  role,
  checked,
  onToggle,
  title,
  description,
  testId,
}: {
  role: 'radio' | 'checkbox';
  checked: boolean;
  onToggle: () => void;
  title: string;
  description: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      onClick={onToggle}
      data-testid={testId}
      className={cn(
        'border-hairline flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
        checked ? 'border-border-accent bg-bg-accent' : 'border-border-strong bg-surface-2',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center border-2',
          role === 'radio' ? 'rounded-full' : 'rounded',
          checked ? 'border-accent-solid bg-accent-solid' : 'border-border-strong bg-surface-2',
        )}
      >
        {checked && (
          <span
            className={cn(
              'bg-surface-2',
              role === 'radio' ? 'size-1.5 rounded-full' : 'size-2 rounded-sm',
            )}
          />
        )}
      </span>
      <span>
        <b className="block text-2sm font-semibold text-text-primary">{title}</b>
        <span className="text-xs text-text-secondary">{description}</span>
      </span>
    </button>
  );
}

/**
 * CLIENT-SESSION-43 (`design-reference-season.html`, "Create form" and "Edit form"): the season form, in place in the Seasons segment. Name, the first and last day
 * (dates in the group's timezone, a season lasts at most `maxDays` and cannot start in the past), which sessions count (Automatic or Manual) and "Start from the
 * group's ranks"; the stat list and the ranking rule are shown **read-only** with the tip that they come from the group. Save needs a name, both dates and dates the form
 * can check (the server still refuses an overlap or a third open season, and its coded line shows above the fields). On an edit, Save needs a change and Cancel season
 * is offered. Owns only the draft; the caller owns the data.
 */
export function SeasonForm({
  season,
  defaults,
  onSubmit,
  onDiscard,
  onCancelSeason,
  isSaving,
  errorText,
}: SeasonFormProps) {
  const { t } = useTranslation('statistics');
  const [start] = useState<SeasonDraft>(() =>
    season === null ? emptySeasonDraft() : draftFromSeason(season),
  );
  const [draft, setDraft] = useState<SeasonDraft>(start);
  const edit = season !== null;
  const problem = seasonProblem(draft, defaults);
  // A new season is dirty as soon as anything differs from an empty form; an edit, when it differs from the season it started as. The Statistics tab's leave guard reads it.
  const dirty = isSeasonDraftDirty(draft, start);
  const blinking = useSettingsDirtyStore((state) => state.blinking === 'seasonForm');
  const setDirtyFlag = useSettingsDirtyStore((state) => state.setDirty);
  useEffect(() => {
    setDirtyFlag('seasonForm', dirty);
    return () => setDirtyFlag('seasonForm', false);
  }, [dirty, setDirtyFlag]);
  const canSave = problem === null && (!edit || dirty) && !isSaving;
  const dateProblem =
    problem === 'START_IN_PAST' || problem === 'END_BEFORE_START' || problem === 'TOO_LONG'
      ? problem
      : null;
  const set = (patch: Partial<SeasonDraft>) => setDraft((current) => ({ ...current, ...patch }));
  // The last day is limited to `maxDays` after the start: the input's max, and a start or a last day that goes past it is pulled back to it.
  const endLimit =
    draft.startDate === '' ? undefined : seasonEndLimit(draft.startDate, defaults.maxDays);
  const setStartDate = (startDate: string) => {
    const limit = startDate === '' ? undefined : seasonEndLimit(startDate, defaults.maxDays);
    set({
      startDate,
      endDate: limit !== undefined && draft.endDate > limit ? limit : draft.endDate,
    });
  };
  const setEndDate = (endDate: string) =>
    set({ endDate: endLimit !== undefined && endDate > endLimit ? endLimit : endDate });
  const setMode = (collectionMode: SeasonCollectionMode) => set({ collectionMode });
  const stats = season ?? defaults;

  return (
    <div
      className={cn('border-hairline rounded-xl border-border bg-surface-2 p-3.5', blinking && 'settings-blink')}
      data-testid="season-form"
      data-blink={blinking ? 'true' : undefined}
    >
      <h3 className="mb-2.5 text-sm font-semibold text-text-primary">
        {edit ? t('group.seasons.form.editTitle') : t('group.seasons.form.createTitle')}
      </h3>
      <div className="flex max-w-[45rem] flex-col gap-3.5">
        {errorText !== undefined && (
          <p
            role="alert"
            className="flex items-start gap-1.5 rounded-lg bg-bg-danger px-2.5 py-2 text-xs text-text-danger"
          >
            {errorText}
          </p>
        )}
        {edit && (
          <p className="border-hairline flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-xs text-text-secondary">
            <IconInfoCircle
              className="mt-px size-3.5 shrink-0 text-text-muted"
              aria-hidden="true"
            />
            {t('group.seasons.form.editHint')}
          </p>
        )}
        <div>
          <Label htmlFor="season-name" className={FIELD_LABEL}>
            {t('group.seasons.form.name')}
          </Label>
          <Input
            id="season-name"
            value={draft.name}
            maxLength={MAX_SEASON_NAME}
            placeholder={t('group.seasons.form.namePlaceholder')}
            onChange={(event) => set({ name: event.target.value.slice(0, MAX_SEASON_NAME) })}
          />
          <p className="mt-1 text-xs text-text-muted">{t('group.seasons.form.nameHelp')}</p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0">
            <Label htmlFor="season-start" className={FIELD_LABEL}>
              {t('group.seasons.form.startDate')}
            </Label>
            <Input
              id="season-start"
              type="date"
              value={draft.startDate}
              min={defaults.today}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="season-end" className={FIELD_LABEL}>
              {t('group.seasons.form.endDate')}
            </Label>
            <Input
              id="season-end"
              type="date"
              value={draft.endDate}
              min={draft.startDate !== '' ? draft.startDate : defaults.today}
              max={endLimit}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-text-muted">
          {defaults.timezone === null
            ? t('group.seasons.form.datesHelpNoZone', { max: defaults.maxDays })
            : t('group.seasons.form.datesHelp', {
                timezone: defaults.timezone,
                max: defaults.maxDays,
              })}
        </p>
        <p className="-mt-2 text-xs text-text-muted" data-testid="season-overlap-hint">
          {t('group.seasons.form.overlapHint')}
        </p>
        {dateProblem !== null && (
          <p
            role="status"
            className="-mt-2 text-xs text-text-danger"
            data-testid="season-date-problem"
          >
            {t(`group.seasons.form.problems.${dateProblem}`, { max: defaults.maxDays })}
          </p>
        )}
        <div
          role="radiogroup"
          aria-label={t('group.seasons.form.which')}
          className="flex flex-col gap-2"
        >
          <span className={FIELD_LABEL}>{t('group.seasons.form.which')}</span>
          <OptionCard
            role="radio"
            checked={draft.collectionMode === 'AUTO'}
            onToggle={() => setMode('AUTO')}
            title={t('group.seasons.form.autoTitle')}
            description={t('group.seasons.form.autoDescription')}
            testId="season-mode-auto"
          />
          <OptionCard
            role="radio"
            checked={draft.collectionMode === 'MANUAL'}
            onToggle={() => setMode('MANUAL')}
            title={t('group.seasons.form.manualTitle')}
            description={t('group.seasons.form.manualDescription')}
            testId="season-mode-manual"
          />
        </div>
        <OptionCard
          role="checkbox"
          checked={draft.inheritRanks}
          onToggle={() => set({ inheritRanks: !draft.inheritRanks })}
          title={t('group.seasons.form.inheritTitle')}
          description={t('group.seasons.form.inheritDescription')}
          testId="season-inherit"
        />
        <SeasonRuleSummary statsConfig={stats.statsConfig} rankingRule={stats.rankingRule} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={!canSave}
            onClick={() => onSubmit(draftToPayload(draft))}
          >
            {isSaving
              ? t('group.seasons.form.saving')
              : edit
                ? t('group.seasons.form.save')
                : t('group.seasons.form.create')}
          </Button>
          <Button variant="outline" size="sm" onClick={onDiscard} disabled={isSaving}>
            {t('group.seasons.form.discard')}
          </Button>
          {edit && onCancelSeason !== undefined && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto border-text-danger text-text-danger"
              onClick={onCancelSeason}
              disabled={isSaving}
            >
              <IconBan className="size-3.5" aria-hidden="true" />
              {t('group.seasons.form.cancelSeason')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
