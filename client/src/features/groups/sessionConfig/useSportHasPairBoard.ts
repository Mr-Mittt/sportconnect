import { useResultSchema } from '@/shared/hooks/useResultSchema';

/**
 * CLIENT-SESSION-62: whether the sport's boards include a **Pair / Đôi** board: its result schema's `record.scoreboard.groupBy` names `PARTNER`
 * (badminton: each teammate). A sport that groups by `TEAM` (football) or by nothing has no pair board, so the settings show only the
 * Single ranking. `groupBy` is a list whose first usable entry counts (`{by: PARTNER}` or `{by: TEAM, size}`), as the server reads it.
 * Read from the member-facing `GET /api/sports/{sportId}/result-schema`; `false` while it loads or when the sport records no results.
 */
export function useSportHasPairBoard(sportId: number | null | undefined): boolean {
  const schema = useResultSchema(sportId ?? undefined);
  return hasPairBoard(schema.data);
}

/** The pure part: `true` when the first usable `groupBy` entry of the document's `record.scoreboard` is `PARTNER`. */
export function hasPairBoard(document: Record<string, unknown> | null | undefined): boolean {
  const record = document?.record;
  if (typeof record !== 'object' || record === null) return false;
  const scoreboard = (record as Record<string, unknown>).scoreboard;
  if (typeof scoreboard !== 'object' || scoreboard === null) return false;
  const groupBy = (scoreboard as Record<string, unknown>).groupBy;
  if (!Array.isArray(groupBy)) return false;
  for (const entry of groupBy) {
    if (typeof entry !== 'object' || entry === null) continue;
    const by = (entry as Record<string, unknown>).by;
    if (by === 'PARTNER') return true;
    if (by === 'TEAM') return false;
  }
  return false;
}

/**
 * CLIENT-SESSION-62: the sport's own list of stats: its result schema's `record.scoreboard.columns` (catalog keys, in the sport's order). What "Reset to
 * default" puts in the group's list. `null` while the schema loads or when the sport has none.
 */
export function useSportScoreboardColumns(sportId: number | null | undefined): string[] | null {
  const schema = useResultSchema(sportId ?? undefined);
  return scoreboardColumns(schema.data);
}

export function scoreboardColumns(document: Record<string, unknown> | null | undefined): string[] | null {
  const record = document?.record;
  if (typeof record !== 'object' || record === null) return null;
  const scoreboard = (record as Record<string, unknown>).scoreboard;
  if (typeof scoreboard !== 'object' || scoreboard === null) return null;
  const columns = (scoreboard as Record<string, unknown>).columns;
  return Array.isArray(columns) ? columns.filter((column): column is string => typeof column === 'string') : null;
}
