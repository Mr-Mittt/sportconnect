import i18next from 'i18next';
import catalog from '@/features/session/recordSchema/record-ui-v1.json';

/**
 * CLIENT-SESSION-61: the client's view of the statistics catalog (`StatsCatalog` on the server), read from the one mirror the
 * client keeps, `record-ui-v1.json` (`COMPETITIVE.scoreboard`). The statistics tables and the boards build their columns from a
 * sport's (or a group's) `columns` list: this is where they ask what a stat is, so none of them decides it again.
 *
 * The server's `StatsCatalogSpec` compares only the column list and the ids with the mirror; `singleOnly` is checked against the
 * Java catalog by the server itself and, here, only for being a subset of the columns (`statsCatalog.test.ts`).
 */
const SCOREBOARD = catalog.COMPETITIVE.scoreboard as {
  columns: string[];
  statIds: Record<string, number>;
  singleOnly?: string[];
};

/** Every catalog stat, in the catalog's order. */
export const STAT_KEYS: readonly string[] = SCOREBOARD.columns;

/** The global id of each stat (the same numbers the server uses). */
export const STAT_IDS: Readonly<Record<string, number>> = SCOREBOARD.statIds;

const SINGLE_ONLY: readonly string[] = SCOREBOARD.singleOnly ?? [];

/**
 * A stat that applies to a single player only (`sessions` today): a pair, partner or team entry never holds it, and a ranking
 * rule that names it is refused for a board that is not the single players'.
 */
export function isSingleOnlyStat(key: string): boolean {
  return SINGLE_ONLY.includes(key);
}

/**
 * Whose numbers a table or board row shows: one `player`, or a `combo` (a pair, a partner or a team: the `pairs` and `partners`
 * lists of the statistics answers, the PARTNER board). All combos behave the same here.
 */
export type StatSubject = 'player' | 'combo';

/**
 * The columns a row of `subject` may show: the given list in its own order, without the single-only stats for a combo. The server
 * already leaves them out of a pair's or partner's values; this keeps a client-built column list honest too.
 */
export function columnsFor(columns: readonly string[], subject: StatSubject): string[] {
  return subject === 'player'
    ? [...columns]
    : columns.filter((column) => !isSingleOnlyStat(column));
}

/** The localized label of a stat (`session:result.scoreboard.columns.<key>`), the key itself for a stat this client has no label for. */
export function statColumnLabel(key: string): string {
  const path = `session:result.scoreboard.columns.${key}`;
  return i18next.exists(path) ? i18next.t(path) : key;
}
