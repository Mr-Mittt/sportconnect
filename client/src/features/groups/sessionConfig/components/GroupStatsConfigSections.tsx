import { useEffect, useState } from 'react';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { narrowSportRule } from '../rankingDraft';
import { settingsErrorText } from '../settingsErrors';
import { useGroupStatsConfigData } from '../useGroupStatsConfigData';
import { GroupRankingPart } from './GroupRankingPart';
import { GroupStatsListPart } from './GroupStatsListPart';
import { SettingsPart } from './SettingsPart';

/** Which part of the section is meant: the Leaderboard's "Change" asks for one of the two ranking parts. */
export type StatsConfigPart = 'statistics' | 'rankingSingle' | 'rankingPair';

interface GroupStatsConfigSectionsProps {
  groupId: number;
  /** The group's sport: decides whether there is a Pair / Đôi board (and so a Pair ranking part). */
  sportId: number | null | undefined;
  canEdit: boolean;
  /** The group's switch: while it is off the parts are read-only (what was counted stays). */
  switchOn: boolean;
  /** A part to open (the Leaderboard's "Change"); `onFocusHandled` is called once it is open. */
  focusPart?: StatsConfigPart | null;
  onFocusHandled?: () => void;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-SESSION-62 (with CLIENT-SESSION-66's rule editor): the three collapsible parts under the group settings' statistics switch
 * (`design-reference-group-stats-list.html`), collapsed by default: **Statistics** (the group's one list of stats), **Ranking · Single / Cá nhân**
 * (every sport) and **Ranking · Pair / Đôi** (only a sport that groups by PARTNER). Owns which parts are open and the data of the three; each part saves
 * on its own. Nothing is shown while the sport's statistics are off (the settings answer has no list then).
 */
export function GroupStatsConfigSections({
  groupId,
  sportId,
  canEdit,
  switchOn,
  focusPart = null,
  onFocusHandled,
  i18nOverridePrefix,
}: GroupStatsConfigSectionsProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [open, setOpen] = useState<Record<StatsConfigPart, boolean>>({
    statistics: false,
    rankingSingle: false,
    rankingPair: false,
  });
  const openKinds: LeaderboardKind[] = [
    ...(open.rankingSingle ? (['SINGLE'] as const) : []),
    ...(open.rankingPair ? (['PARTNER'] as const) : []),
  ];
  const data = useGroupStatsConfigData(groupId, sportId, true, openKinds);

  // A requested part opens once per request: the request is noticed while rendering (not in an effect), then reported as handled.
  const [seenFocus, setSeenFocus] = useState<StatsConfigPart | null>(null);
  if (focusPart !== seenFocus) {
    setSeenFocus(focusPart);
    if (focusPart !== null) setOpen((current) => ({ ...current, [focusPart]: true }));
  }
  useEffect(() => {
    if (focusPart !== null) onFocusHandled?.();
  }, [focusPart, onFocusHandled]);

  const { effective } = data;
  if (effective === undefined || effective === null) return null;

  const collected = effective.columns;
  const rankingPart = (kind: LeaderboardKind, part: 'rankingSingle' | 'rankingPair') => {
    const own = data.ruleOf(kind);
    const board = data.boardSortOf(kind);
    // the sport's rule as this group would follow it (a key it does not collect is dropped); `undefined` while it loads, `null` when it has none
    const sportRule = data.sportRulesLoaded
      ? narrowSportRule(kind, data.sportRuleOf(kind), collected)
      : undefined;
    const sort = own?.sort ?? sportRule?.sort ?? board?.sort ?? [];
    const require = own?.require ?? sportRule?.require ?? [];
    const failed =
      data.ruleError?.kind === kind
        ? (settingsErrorText(t, data.ruleError.error) ?? t('settings.ranking.error'))
        : undefined;
    return (
      <SettingsPart
        id={`group-settings-${part}`}
        title={t('settings.ranking.title', { kind: t(`settings.ranking.kind.${kind}`) })}
        open={open[part]}
        onOpenChange={(next) => setOpen((current) => ({ ...current, [part]: next }))}
      >
        {/* the part starts again from the rule when it changes (a save, a removal, or the board answering) */}
        <GroupRankingPart
          key={`${kind}-${own?.version ?? 'sport'}-${JSON.stringify([sort, require])}`}
          kind={kind}
          collected={collected}
          sort={sort}
          require={require}
          hasOwn={own !== undefined}
          sportRule={sportRule}
          noRuleKnown={
            own === undefined &&
            sportRule === null &&
            board !== undefined &&
            board.sort.length === 0
          }
          canEdit={canEdit}
          disabled={!switchOn}
          onSave={data.saveRule}
          onReset={data.resetRule}
          isSaving={data.ruleBusy === kind}
          errorText={failed}
          i18nOverridePrefix={i18nOverridePrefix}
        />
      </SettingsPart>
    );
  };

  return (
    <div className="mt-1 flex flex-col" data-testid="stats-config-sections">
      {!switchOn && (
        <p className="mb-2 rounded-lg bg-amber-50 px-2.5 py-2 text-2xs text-amber-800">
          {t('settings.statsList.offNote')}
        </p>
      )}
      <SettingsPart
        id="group-settings-statistics-list"
        title={t('settings.statsList.title')}
        hint={t('settings.statsList.hint')}
        open={open.statistics}
        onOpenChange={(next) => setOpen((current) => ({ ...current, statistics: next }))}
      >
        <GroupStatsListPart
          key={JSON.stringify(effective)}
          effective={effective}
          canEdit={canEdit}
          disabled={!switchOn}
          sportColumns={data.sportColumns}
          onSave={data.saveStatsList}
          onReset={data.resetStatsList}
          isSaving={data.isSavingStats}
          errorText={
            data.statsError === null
              ? undefined
              : (settingsErrorText(t, data.statsError) ?? t('settings.statsList.errors.generic'))
          }
          i18nOverridePrefix={i18nOverridePrefix}
        />
      </SettingsPart>
      {rankingPart('SINGLE', 'rankingSingle')}
      {data.hasPairBoard && rankingPart('PARTNER', 'rankingPair')}
    </div>
  );
}
