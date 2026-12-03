import { IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { statColumnLabel } from '@/shared/lib/statsCatalog';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import type {
  LeaderboardKind,
  LeaderboardSortItem,
  RankingRequire,
  RankingRulePayload,
} from '@/shared/types/leaderboard';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Select } from '@/shared/ui/select';
import {
  draftFromRule,
  draftToPayload,
  isRankingDirty,
  keysTakenElsewhere,
  rankingOptions,
  rankingProblem,
  sameRule,
  setSlotDir,
  setSlotKey,
  type RankingDraft,
  type RuleSource,
} from '../rankingDraft';
import { ChoiceDialog } from './ChoiceDialog';

interface GroupRankingPartProps {
  kind: LeaderboardKind;
  /** The group's collected stats (the Statistics part's list): the dropdowns' choices (a Pair ranking leaves out the single-only ones). */
  collected: readonly string[];
  /** The order the part starts as: the group's own rule, or the order the board was built with (the sport's). */
  sort: readonly LeaderboardSortItem[];
  require: readonly RankingRequire[];
  /** The group has its own rule for this kind (else the sport's follows). */
  hasOwn: boolean;
  /** CLIENT-SESSION-73: the sport's default rule of this kind as the group would follow it (what Reset to default fills in); `undefined` while it loads, `null` when the sport has none for the kind. */
  sportRule?: RuleSource | null;
  /** The board has never been built with a rule: no rule in force is known (the sport has none, or the group collects none of its stats). */
  noRuleKnown: boolean;
  canEdit: boolean;
  disabled: boolean;
  onSave: (payload: RankingRulePayload) => void;
  /** Removes the group's own rule of this kind (what Save sends when the form is the sport's rule). */
  onReset: (kind: LeaderboardKind) => void;
  isSaving: boolean;
  errorText?: string;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-SESSION-62 (and CLIENT-SESSION-66): the body of a **Ranking** part for one kind: where the order comes from (this group's own rule, or the
 * sport's), **four fixed slots** in priority order (a dropdown of the group's collected stats, each used once; an empty slot is blank and a chosen one has a
 * red cross to clear it; and a High first / Low first toggle, High first = DESC by default) and "Listed from N games" (a number above 0, sent as a
 * `games >= N` condition). Save (the primary button) sends the filled slots; **Undo** (asked first) rolls the unsaved changes back; **Reset to default**
 * (asked first) marks "the sport's rule will apply" in the form and Save then removes the group's own rule. The rule applies at the next build. The part tells
 * the Settings tab when it holds unsaved changes. Presentational: the caller owns the data and gives the part a `key` that changes with the rule.
 */
export function GroupRankingPart({
  kind,
  collected,
  sort,
  require,
  hasOwn,
  sportRule,
  noRuleKnown,
  canEdit,
  disabled,
  onSave,
  onReset,
  isSaving,
  errorText,
  i18nOverridePrefix,
}: GroupRankingPartProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [start] = useState<RankingDraft>(() => draftFromRule(sort, require));
  const [draft, setDraft] = useState<RankingDraft>(start);
  const [pending, setPending] = useState<'undo' | 'reset' | null>(null);
  const editable = canEdit && !disabled;
  const locked = !editable;
  const sportDraft =
    sportRule === undefined || sportRule === null
      ? null
      : draftFromRule(sportRule.sort, sportRule.require);
  const matchesSport = sportDraft !== null && sameRule(draft, sportDraft);
  const options = rankingOptions(kind, collected);
  const problem = rankingProblem(draft);
  const dirty = isRankingDirty(draft, start);
  const partId = kind === 'PARTNER' ? 'rankingPair' : 'rankingSingle';
  const blinking = useSettingsDirtyStore((state) => state.blinking === partId);
  const setDirtyFlag = useSettingsDirtyStore((state) => state.setDirty);
  useEffect(() => {
    setDirtyFlag(partId, dirty);
    return () => setDirtyFlag(partId, false);
  }, [dirty, partId, setDirtyFlag]);

  // A form that is the sport's rule is saved as "no rule of its own": the group follows the sport again.
  const save = () => {
    if (matchesSport) {
      if (hasOwn) onReset(kind);
      return;
    }
    onSave(draftToPayload(kind, draft));
  };
  const dialogTexts =
    pending === 'reset'
      ? {
          title: 'settings.ranking.resetDialog.title',
          body: 'settings.ranking.resetDialog.body',
          confirm: 'settings.ranking.resetDialog.confirm',
        }
      : {
          title: 'settings.undoDialog.title',
          body: 'settings.undoDialog.body',
          confirm: 'settings.undoDialog.confirm',
        };

  return (
    <div className="flex flex-col gap-1" data-testid={`ranking-part-${kind}`}>
      <p className="mb-1 text-2xs text-text-secondary">
        {t('settings.ranking.orderedBy')}{' '}
        <b className="font-semibold text-text-primary">
          {t(hasOwn ? 'settings.ranking.sourceOwn' : 'settings.ranking.sourceSport')}
        </b>
        {!hasOwn && ' ' + t('settings.ranking.sourceNone')}
      </p>
      {noRuleKnown && !hasOwn && (
        <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-2xs text-amber-800">
          {t('settings.ranking.noRuleKnown')}
        </p>
      )}
      {draft.slots.map((slot, index) => {
        const taken = keysTakenElsewhere(draft, index);
        const chosen = slot.key !== null;
        const slotChanged =
          slot.key !== start.slots[index]?.key ||
          (slot.key !== null && slot.dir !== start.slots[index]?.dir);
        const blinkSlot = blinking && slotChanged;
        return (
          <div
            key={index}
            className={`grid grid-cols-[1.25rem_1fr_auto] items-center gap-2 py-1 ${blinkSlot ? 'settings-blink' : ''}`}
            data-blink={blinkSlot ? 'true' : undefined}
          >
            <span className="text-center text-2xs text-text-muted">{index + 1}</span>
            <div className="relative">
              <Select
                aria-label={t('settings.ranking.slotAria', { n: index + 1 })}
                value={slot.key ?? ''}
                disabled={locked}
                className={chosen && !locked ? 'pr-14' : undefined}
                onChange={(event) =>
                  setDraft(
                    setSlotKey(draft, index, event.target.value === '' ? null : event.target.value),
                  )
                }
              >
                {/* an empty slot is blank: there is no "None" to choose, the red cross clears a chosen one */}
                <option value="" hidden disabled />
                {options.map((key) => (
                  <option key={key} value={key} disabled={taken.has(key)}>
                    {statColumnLabel(key)}
                  </option>
                ))}
              </Select>
              {chosen && !locked && (
                <button
                  type="button"
                  aria-label={t('settings.ranking.clearAria', { n: index + 1 })}
                  onClick={() => setDraft(setSlotKey(draft, index, null))}
                  className="absolute top-1/2 right-7 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-text-danger hover:bg-bg-danger focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
                >
                  <IconX className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div
              role="group"
              aria-label={t('settings.ranking.dirAria', { n: index + 1 })}
              className="inline-flex h-8 overflow-hidden rounded-full border-hairline border-border-strong"
            >
              {(['DESC', 'ASC'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  aria-pressed={slot.dir === dir}
                  disabled={locked || slot.key === null}
                  onClick={() => setDraft(setSlotDir(draft, index, dir))}
                  className={`cursor-pointer px-2.5 text-2xs disabled:cursor-not-allowed disabled:opacity-50 ${
                    slot.dir === dir
                      ? 'bg-bg-accent font-medium text-text-accent'
                      : 'bg-surface-2 text-text-secondary'
                  }`}
                >
                  {t(dir === 'DESC' ? 'settings.ranking.high' : 'settings.ranking.low')}
                </button>
              ))}
            </div>
          </div>
        );
      })}

      <div
        className={`mt-2 flex items-center gap-2 text-2sm ${blinking && draft.minGames !== start.minGames ? 'settings-blink' : ''}`}
        data-blink={blinking && draft.minGames !== start.minGames ? 'true' : undefined}
      >
        <span>{t('settings.ranking.listedFrom')}</span>
        <Input
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          value={draft.minGames}
          disabled={locked}
          aria-label={t('settings.ranking.minAria')}
          onChange={(event) => setDraft({ ...draft, minGames: event.target.value })}
          className="w-20 text-center"
        />
        <span>{t('settings.ranking.games')}</span>
      </div>

      {draft.hadWeightedSum && (
        <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-2 text-2xs text-amber-800">
          {t('settings.ranking.weighted')}
        </p>
      )}
      {editable && dirty && problem !== null && (
        <p role="alert" className="mt-1 text-2xs text-text-danger">
          {t(problem === 'NO_KEY' ? 'settings.ranking.noKey' : 'settings.ranking.minInvalid')}
        </p>
      )}
      {errorText !== undefined && (
        <p
          role="alert"
          className="mt-1 rounded-lg bg-bg-danger px-2.5 py-2 text-2xs text-text-danger"
        >
          {errorText}
        </p>
      )}

      {editable && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={sportDraft === null || matchesSport || isSaving}
              onClick={() => setPending('reset')}
            >
              {t('settings.ranking.resetDefault')}
            </Button>
            <span className="flex-1" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!dirty || isSaving}
              onClick={() => setPending('undo')}
            >
              {t('settings.undo')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!dirty || problem !== null || isSaving}
              onClick={save}
            >
              {isSaving ? t('settings.ranking.saving') : t('settings.ranking.save')}
            </Button>
          </div>
          <p className="mt-2 text-2xs text-text-muted">{t('settings.ranking.fine')}</p>
        </div>
      )}

      <ChoiceDialog
        isOpen={pending !== null}
        title={t(dialogTexts.title)}
        body={t(dialogTexts.body)}
        choices={[
          {
            key: 'back',
            label: t('settings.statsList.back'),
            variant: 'outline',
            onSelect: () => setPending(null),
          },
          {
            key: 'confirm',
            label: t(dialogTexts.confirm),
            variant: 'primary',
            onSelect: () => {
              if (pending === 'undo') setDraft(start);
              else if (pending === 'reset' && sportDraft !== null) setDraft(sportDraft);
              setPending(null);
            },
          },
        ]}
        onClose={() => setPending(null)}
      />
    </div>
  );
}
