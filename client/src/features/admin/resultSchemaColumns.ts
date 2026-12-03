/**
 * SPORT-19: whether a record schema document lists scoreboard columns, i.e. `record.scoreboard.columns`
 * is a non-empty array. The server collects only the statistics those columns name, so a sport with
 * statistics switched on and no columns collects nothing (`STATISTICS_NOT_CONFIGURED`).
 *
 * The document type is `Record<string, unknown>`, so every step is checked: a missing document
 * (`null`, a sport with no schema), a missing `record` or `scoreboard`, a `columns` that is not an
 * array, or an empty one all answer `false`.
 */
export function hasScoreboardColumns(document: unknown): boolean {
  if (typeof document !== 'object' || document === null) return false;
  const record = (document as Record<string, unknown>).record;
  if (typeof record !== 'object' || record === null) return false;
  const scoreboard = (record as Record<string, unknown>).scoreboard;
  if (typeof scoreboard !== 'object' || scoreboard === null) return false;
  const columns = (scoreboard as Record<string, unknown>).columns;
  return Array.isArray(columns) && columns.length > 0;
}
