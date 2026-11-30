import { useTranslation } from 'react-i18next';
import { formatStatValue, NO_VALUE } from '@/shared/lib/statsFormat';

interface StatValueProps {
  /** The catalog key of the stat (decides the format: `winRate` is a percentage, the differences are signed). */
  statKey: string;
  value: number | null | undefined;
}

/**
 * CLIENT-SESSION-41: one statistics value. A value that is `null` is an en dash that says "No value" to a screen reader, never a zero
 * (a stat no game has given yet has no value).
 */
export function StatValue({ statKey, value }: StatValueProps) {
  const { t } = useTranslation('statistics');
  const text = formatStatValue(statKey, value);
  if (text === NO_VALUE) {
    return (
      <span className="text-text-muted" aria-label={t('noValue')}>
        {NO_VALUE}
      </span>
    );
  }
  return <span className="tabular-nums">{text}</span>;
}
