import type { ReactNode } from 'react';
import { columnsFor, statColumnLabel, type StatSubject } from '@/shared/lib/statsCatalog';
import type { StatValues } from '@/shared/types/statistics';
import { StatValue } from './StatValue';

export interface StatsRow {
  key: string;
  /** The row's name cell (a `StatsPlayers`). */
  who: ReactNode;
  values: StatValues;
}

interface StatsTableProps {
  /** The sport's columns, in order. */
  columns: readonly string[];
  rows: StatsRow[];
  /** The first column's heading ("Pair", "Partner", "Member"). */
  firstColumnLabel: string;
  /** Whose numbers the rows are: a combo (a pair, a partner, a team) never shows a single-only stat such as `sessions`. */
  subject: StatSubject;
  ariaLabel: string;
}

/**
 * CLIENT-SESSION-41: the statistics list shared by the profile (pairs or partners), the group's members (CLIENT-SESSION-65) and the
 * season statistics (CLIENT-SESSION-68) (`design-reference-statistics.html`). The columns come from the sport (`columns`, a list of catalog
 * keys) and are labelled by `statColumnLabel`; a value that is null is a dash. **A card per row below 640px of its own width** (the name on
 * top, then one line of "Label: value" pairs that wraps only when it must, nothing scrolls sideways), **a table from 640px** (a container query, so it follows the
 * space it is given, not the window).
 */
export function StatsTable({
  columns,
  rows,
  firstColumnLabel,
  subject,
  ariaLabel,
}: StatsTableProps) {
  const shown = columnsFor(columns, subject);
  return (
    <div className="@container">
      <table
        className="hidden w-full border-collapse text-2sm @min-[40rem]:table"
        aria-label={ariaLabel}
        data-testid="stats-table"
      >
        <thead>
          <tr>
            <th scope="col" className="pb-2 text-left text-2xs font-medium text-text-muted">
              {firstColumnLabel}
            </th>
            {shown.map((column) => (
              <th
                key={column}
                scope="col"
                className="px-2.5 pb-2 text-right text-2xs font-medium whitespace-nowrap text-text-muted"
              >
                {statColumnLabel(column)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-hairline-t border-border">
              <td className="py-2 pr-2">{row.who}</td>
              {shown.map((column) => (
                <td key={column} className="px-2.5 py-2 text-right">
                  <StatValue statKey={column} value={row.values[column]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul
        className="flex flex-col gap-2 @min-[40rem]:hidden"
        aria-label={ariaLabel}
        data-testid="stats-cards"
      >
        {rows.map((row) => (
          <li
            key={row.key}
            className="border-hairline rounded-lg border-border bg-surface-2 px-3 py-2.5"
          >
            <div className="mb-1.5">{row.who}</div>
            {/* One line of "Label: value" pairs (wrapping only when the phone is too narrow), not a label over a value: it saves a row. */}
            <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-2xs">
              {shown.map((column) => (
                <div key={column} className="flex gap-1" data-stat={column}>
                  <dt className="text-text-muted">{statColumnLabel(column)}:</dt>
                  <dd className="font-medium">
                    <StatValue statKey={column} value={row.values[column]} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
