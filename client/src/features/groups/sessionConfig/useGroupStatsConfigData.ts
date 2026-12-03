import { useState } from 'react';
import { useLeaderboard } from '@/features/leaderboard/useLeaderboard';
import type { LeaderboardKind, RankingRule, RankingRulePayload } from '@/shared/types/leaderboard';
import { useGroupSessionSettings, useUpdateGroupSessionSettings } from './hooks';
import {
  useDeleteGroupRankingRule,
  useGroupRankingRules,
  useSaveGroupRankingRule,
  useSportDefaultRankingRules,
} from './rankingHooks';
import type { EffectiveStatsConfig, GroupStatsConfig } from './types';
import { useSportHasPairBoard, useSportScoreboardColumns } from './useSportHasPairBoard';

/** What the Statistics and the two Ranking parts of the group settings read and do (CLIENT-SESSION-62). */
export interface GroupStatsConfigData {
  /** The list in force; `null` while the sport's statistics are off, `undefined` while the settings load or failed. */
  effective: EffectiveStatsConfig | null | undefined;
  /** The group's own list, or `null` when it has none (the sport's applies). */
  own: GroupStatsConfig | null | undefined;
  /** The sport groups by PARTNER: there is a Pair / Đôi board and so a Pair ranking part. */
  hasPairBoard: boolean;
  /** The sport's own list of stats (what "Reset to default" fills in); `null` while unknown. */
  sportColumns: string[] | null;
  saveStatsList: (config: GroupStatsConfig) => void;
  resetStatsList: () => void;
  isSavingStats: boolean;
  statsError: unknown;
  /** The group's own rule of a kind, or `undefined` (the sport's rule follows). */
  ruleOf: (kind: LeaderboardKind) => RankingRule | undefined;
  /** CLIENT-SESSION-73: the sport's default rule of a kind, or `undefined` when it has none (or it has not loaded). */
  sportRuleOf: (kind: LeaderboardKind) => RankingRule | undefined;
  /** The sport's default rules have loaded: a kind without one then has none to reset to. */
  sportRulesLoaded: boolean;
  /** The sort the board of a kind was built with (the order in force, the sport's when the group has no rule), once it is read; `undefined` before. */
  boardSortOf: (kind: LeaderboardKind) => ReturnType<typeof useLeaderboard>['board'] | undefined;
  saveRule: (payload: RankingRulePayload) => void;
  resetRule: (kind: LeaderboardKind) => void;
  /** The kind whose save or removal is in flight, or `null`. */
  ruleBusy: LeaderboardKind | null;
  /** The kind that last failed and why, or `null`. */
  ruleError: { kind: LeaderboardKind; error: unknown } | null;
}

/**
 * CLIENT-SESSION-62 (SESSION-84 and SESSION-54 slice B): the data boundary of the group settings' stats list and ranking rules. The list comes from the
 * settings answer (`statsConfig` and `effectiveStatsConfig`, the same query the other sections read) and is saved with the settings `PUT`; the rules
 * are `GET / PUT / DELETE /leaderboard/rules`. `openKinds` says which boards to read (only the open ranking parts need one: the order a board was
 * built with is what a kind without an own rule shows). Each kind has its own save and its own failure, so one part's failure never shows in the other.
 */
export function useGroupStatsConfigData(
  groupId: number | undefined,
  sportId: number | null | undefined,
  enabled: boolean,
  openKinds: readonly LeaderboardKind[] = [],
): GroupStatsConfigData {
  const settings = useGroupSessionSettings(groupId, enabled);
  const update = useUpdateGroupSessionSettings();
  const rules = useGroupRankingRules(groupId, enabled);
  const save = useSaveGroupRankingRule(groupId ?? -1);
  const remove = useDeleteGroupRankingRule(groupId ?? -1);
  const sportRules = useSportDefaultRankingRules(sportId, enabled);
  const hasPairBoard = useSportHasPairBoard(sportId);
  const sportColumns = useSportScoreboardColumns(sportId);
  const scope = groupId === undefined ? undefined : ({ type: 'group', groupId } as const);
  const single = useLeaderboard(scope, 'SINGLE', enabled && openKinds.includes('SINGLE'));
  const pair = useLeaderboard(
    scope,
    'PARTNER',
    enabled && hasPairBoard && openKinds.includes('PARTNER'),
  );
  const [lastKind, setLastKind] = useState<LeaderboardKind | null>(null);

  const ruleBusy = save.isPending || remove.isPending ? lastKind : null;
  const failure = save.isError ? save.error : remove.isError ? remove.error : null;

  return {
    effective:
      settings.data === undefined ? undefined : (settings.data.effectiveStatsConfig ?? null),
    own: settings.data === undefined ? undefined : (settings.data.statsConfig ?? null),
    hasPairBoard,
    sportColumns,
    saveStatsList: (config) =>
      groupId !== undefined && update.mutate({ groupId, payload: { statsConfig: config } }),
    resetStatsList: () =>
      groupId !== undefined && update.mutate({ groupId, payload: { statsConfig: {} } }),
    isSavingStats: update.isPending,
    statsError: update.isError ? update.error : null,
    ruleOf: (kind) => rules.data?.find((rule) => rule.kind === kind),
    sportRuleOf: (kind) => sportRules.data?.find((rule) => rule.kind === kind),
    sportRulesLoaded: sportRules.data !== undefined,
    boardSortOf: (kind) => (kind === 'SINGLE' ? single.board : pair.board),
    saveRule: (payload) => {
      setLastKind(payload.kind);
      remove.reset();
      save.mutate(payload);
    },
    resetRule: (kind) => {
      setLastKind(kind);
      save.reset();
      remove.mutate(kind);
    },
    ruleBusy,
    ruleError: failure !== null && lastKind !== null ? { kind: lastKind, error: failure } : null,
  };
}
