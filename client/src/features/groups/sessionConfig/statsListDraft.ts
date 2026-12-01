import { STAT_KEYS } from '@/shared/lib/statsCatalog';
import type { EffectiveStatsConfig, GroupStatsConfig, SessionsStatConfig } from './types';

/** The `sessions` options of the draft: always a full pair, defaults as the server's (`joined` alone, `OR`). */
export interface SessionsDraft {
  when: Array<'joined' | 'atLeast1Game'>;
  combine: 'AND' | 'OR';
}

/** CLIENT-SESSION-62: the group's stat list while it is edited: which catalog stats are on, and the `sessions` options. */
export interface StatsListDraft {
  columns: string[];
  sessions: SessionsDraft;
}

const DEFAULT_SESSIONS: SessionsDraft = { when: ['joined'], combine: 'OR' };

function sessionsFrom(config: SessionsStatConfig | undefined): SessionsDraft {
  const when = (config?.when ?? []).filter(
    (w): w is 'joined' | 'atLeast1Game' => w === 'joined' || w === 'atLeast1Game',
  );
  return {
    when: when.length > 0 ? when : [...DEFAULT_SESSIONS.when],
    combine: config?.combine ?? DEFAULT_SESSIONS.combine,
  };
}

/** In the catalog's order, whatever order the list came in (the server answers in the sport's order). */
function inCatalogOrder(columns: readonly string[]): string[] {
  return STAT_KEYS.filter((key) => columns.includes(key));
}

/** The draft that equals what is in force now. */
export function draftFromEffective(effective: EffectiveStatsConfig): StatsListDraft {
  return {
    columns: inCatalogOrder(effective.columns),
    sessions: sessionsFrom(effective.config.sessions),
  };
}

const sameSessions = (a: SessionsDraft, b: SessionsDraft) =>
  a.combine === b.combine &&
  a.when.length === b.when.length &&
  a.when.every((w) => b.when.includes(w));

/** Whether the draft differs from what is in force; the `sessions` options count only while `sessions` is on. */
export function isDraftDirty(draft: StatsListDraft, effective: EffectiveStatsConfig): boolean {
  const base = draftFromEffective(effective);
  if (
    draft.columns.length !== base.columns.length ||
    draft.columns.some((key, index) => key !== base.columns[index])
  )
    return true;
  return draft.columns.includes('sessions') && !sameSessions(draft.sessions, base.sessions);
}

/** Turns a stat on or off; the list stays in the catalog's order. */
export function setStat(draft: StatsListDraft, key: string, on: boolean): StatsListDraft {
  const columns = on
    ? inCatalogOrder([...draft.columns, key])
    : draft.columns.filter((column) => column !== key);
  return { ...draft, columns };
}

/** The `statsConfig` to send: the whole `columns` list every time, and the `sessions` options only while that stat is on. */
export function draftToConfig(draft: StatsListDraft): GroupStatsConfig {
  const config: GroupStatsConfig = { columns: draft.columns };
  if (draft.columns.includes('sessions'))
    config.config = { sessions: { when: draft.sessions.when, combine: draft.sessions.combine } };
  return config;
}

/** A stat the sport (or an operand it needs) turned off cannot be switched by a group; `NOT_IN_LIST` and listed stats can. */
export function canToggleStat(key: string, effective: EffectiveStatsConfig): boolean {
  const reason = effective.off[key];
  return reason !== 'SPORT_DISABLED' && reason !== 'OPERAND_DISABLED';
}

/**
 * The draft "Reset to default" fills in (CLIENT-SESSION-62, owner 2026-12-01): the sport's own list of stats (its result schema's scoreboard
 * `columns`) in the catalog's order, without the stats the sport (or an operand) turned off, and the `sessions` defaults. The user then decides to
 * Save it or Undo.
 */
export function draftForSportDefault(sportColumns: readonly string[], effective: EffectiveStatsConfig): StatsListDraft {
  return {
    columns: inCatalogOrder(sportColumns.filter((key) => canToggleStat(key, effective))),
    sessions: { ...DEFAULT_SESSIONS, when: [...DEFAULT_SESSIONS.when] },
  };
}

/** Whether a draft is the sport's default list (the `sessions` options count only while that stat is on): such a list is saved as "no list of its own". */
export function isSportDefault(draft: StatsListDraft, sportDefault: StatsListDraft): boolean {
  if (draft.columns.length !== sportDefault.columns.length || draft.columns.some((key, index) => key !== sportDefault.columns[index])) return false;
  return !draft.columns.includes('sessions') || sameSessions(draft.sessions, sportDefault.sessions);
}
