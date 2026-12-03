import { useTranslation } from 'react-i18next';
import { StatValue } from '@/shared/components/stats/StatValue';
import { columnsFor, statColumnLabel } from '@/shared/lib/statsCatalog';
import type { StatsSplit } from '@/shared/types/statistics';

interface TotalsTableProps {
  columns: readonly string[];
  totals: StatsSplit;
}

/**
 * CLIENT-SESSION-41: the player's totals, one row per stat of the sport and three columns: all games, ranking games and normal
 * games (normal is all minus ranking, derived by the server). A stat with no value is a dash.
 */
export function TotalsTable({ columns, totals }: TotalsTableProps) {
  const { t } = useTranslation('statistics');
  return (
    <table className="w-full border-collapse text-2sm" aria-label={t('totals.ariaLabel')}>
      <thead>
        <tr>
          <th scope="col" className="pb-1.5 text-left text-2xs font-medium text-text-muted">
            <span className="sr-only">{t('totals.stat')}</span>
          </th>
          {(['all', 'ranked', 'normal'] as const).map((split) => (
            <th
              key={split}
              scope="col"
              className="pb-1.5 pl-2 text-right text-2xs font-medium text-text-muted"
            >
              {t(`totals.${split}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {columnsFor(columns, 'player').map((column) => (
          <tr key={column} className="border-hairline-t border-border">
            <th scope="row" className="py-1.5 text-left font-normal text-text-secondary">
              {statColumnLabel(column)}
            </th>
            {(['all', 'ranked', 'normal'] as const).map((split) => (
              <td key={split} className="py-1.5 pl-2 text-right" data-split={split}>
                <StatValue statKey={column} value={totals[split][column]} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
