import type { LeaderboardSortItem } from '@/shared/types/leaderboard';

/** One column of a board: a catalog stat (labelled and formatted by its key) or a weighted sum (a plain "Score"). */
export interface BoardColumn {
  /** Stable React key. */
  id: string;
  /** The catalog key, or `null` for a weighted sum. */
  statKey: string | null;
}

/**
 * CLIENT-SESSION-42: a board's columns are its own sort list, in order (SESSION-54): `values` of an entry follow it, and **only the stats in the
 * sort list can be shown** (not the sport's `columns`). A weighted sum has no key, so it is one "Score" column.
 */
export function boardColumns(sort: readonly LeaderboardSortItem[]): BoardColumn[] {
  return sort.map((item, index) =>
    'key' in item
      ? { id: `key-${item.key}`, statKey: item.key }
      : { id: `sum-${index}`, statKey: null },
  );
}
